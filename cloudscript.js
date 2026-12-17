// Append to your existing Legacy CloudScript revision. Do not replace game handlers.
// Configure these two values before publishing. Use the dedicated operator PlayFab ID shown by the dashboard.
var SS_OWNER_IDS = ['REPLACE_WITH_YOUR_PLAYFAB_PLAYER_ID'];
var SS_CATALOG = 'DLC';
function ssRequireOwner() {
    if (SS_OWNER_IDS.indexOf(currentPlayerId) === -1 || currentPlayerId === 'REPLACE_WITH_YOUR_PLAYFAB_PLAYER_ID') throw 'SS_ACCESS_DENIED';
}
function ssTarget(args) {
    var id = args && args.target;
    if (typeof id !== 'string' || !/^[0-9a-fA-F]{1,32}$/.test(id)) throw 'Invalid PlayFab player ID';
    return id;
}
function ssCatalog() {
    return (server.GetCatalogItems({CatalogVersion: SS_CATALOG}).Catalog || []).filter(function(i) {
        return !i.Bundle && !i.Container && !i.Consumable;
    });
}
function ssInventory(id) {
    return (server.GetUserInventory({PlayFabId:id}).Inventory || []).filter(function(i){return i.CatalogVersion === SS_CATALOG;});
}
handlers.SS_Status = function() { ssRequireOwner(); return {ok:true, catalog:SS_CATALOG}; };
handlers.SS_Catalog = function() {
    ssRequireOwner(); return {items:ssCatalog().map(function(i){return {id:i.ItemId,name:i.DisplayName || i.ItemId};})};
};
handlers.SS_Inventory = function(args) {
    ssRequireOwner(); return {items:ssInventory(ssTarget(args)).map(function(i){return {id:i.ItemId,name:i.DisplayName || i.ItemId,instance:i.ItemInstanceId};})};
};
handlers.SS_Grant = function(args) {
    ssRequireOwner(); var id=ssTarget(args), item=args.item;
    if (typeof item !== 'string' || !ssCatalog().some(function(i){return i.ItemId === item;})) throw 'Item not in configured cosmetic catalog';
    if (ssInventory(id).some(function(i){return i.ItemId === item;})) return {ok:true,message:'Already owned; no duplicate granted'};
    var result=server.GrantItemsToUser({PlayFabId:id,CatalogVersion:SS_CATALOG,ItemIds:[item],Annotation:'SS cosmetics dashboard'});
    var grants=result.ItemGrantResults || [];
    if (!grants.length || grants[0].Result === false || !grants[0].ItemInstanceId) throw 'Grant not confirmed';
    log.info('SS grant',{operator:currentPlayerId,target:id,item:item});
    return {ok:true,message:'Cosmetic granted'};
};
handlers.SS_Revoke = function(args) {
    ssRequireOwner(); var id=ssTarget(args), instance=args.instance;
    if (typeof instance !== 'string' || !ssInventory(id).some(function(i){return i.ItemInstanceId === instance;})) throw 'Inventory instance not found in configured catalog';
    server.RevokeInventoryItem({PlayFabId:id,ItemInstanceId:instance});
    log.info('SS revoke',{operator:currentPlayerId,target:id,instance:instance});
    return {ok:true,message:'Cosmetic revoked'};
};
