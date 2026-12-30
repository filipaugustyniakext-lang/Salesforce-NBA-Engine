/**
 * Pushes Dictionary App banner placeholders to the MCE Data Extension CC_App_Placeholders.
 * Dictionary is the source of truth. Reads and upserts use MarketingCloudApi.REST
 * (MarketingCloudEngagementAPI). Row deletes use MarketingCloudApi.SOAP because
 * REST row delete returns 404 for the intent Data Extension and the same limit
 * is assumed here. Both named credentials share MarketingCloudEngagementoAuth20.
 */
public without sharing class MarketingCloudBannerPlaceholderSync {
    @TestVisible
    private static Boolean skipEnqueue = false;
    @TestVisible
    private static String lastUpsertBody;
    private static Boolean reconcileEnqueued = false;

    @TestVisible
    private static final String DATA_EXTENSION_KEY = 'CC_App_Placeholders';
    private static final Integer PAGE_SIZE = 2500;
    private static final Integer MAX_PAGES = 20;
    private static final Integer UPSERT_CHUNK = 50;

    public class SyncResult {
        public Integer dictionaryCount;
        public Integer skippedCount;
        public Integer deCountBefore;
        public Integer upsertedCount;
        public Integer deletedCount;
        public List<String> upsertedPlaceholderIds;
        public List<String> deletedPlaceholderIds;
        public List<String> skippedPlaceholderIds;
    }

    private class PlaceholderRow {
        public String placeholderId;
        public String bannerType;
        public String appScreen;
        public String productFamily;
        public String positionDescription;
        public Boolean isMainChannel;
        public Datetime updatedAt;
    }

    /** Queue a full reconcile after Dictionary placeholder DML. Safe to call more than once per transaction. */
    public static void enqueueReconcile() {
        if (skipEnqueue == true || reconcileEnqueued == true) {
            return;
        }
        if (System.isFuture() || System.isBatch() || System.isQueueable()) {
            return;
        }
        reconcileEnqueued = true;
        System.enqueueJob(new MarketingCloudBannerPlaceholderSyncQueueable());
    }

    /**
     * Makes CC_App_Placeholders match Channel_Banner_Placement__c.
     * Duplicate Dictionary names produce one DE row, using the latest LastModifiedDate.
     * Rows with no Content Center banner type are skipped. DE rows whose PlaceholderId
     * is not in the synced Dictionary set are deleted.
     */
    public static SyncResult reconcileAll() {
        Map<String, PlaceholderRow> dictionaryRows = loadDictionaryPlaceholders();
        String dataExtensionId = findDataExtensionId();
        Map<String, Map<String, String>> deRows = fetchAllRows(dataExtensionId);

        List<String> skippedIds = new List<String>();
        List<String> upsertedIds = new List<String>();
        List<Object> upsertItems = new List<Object>();
        List<String> dictionaryIds = new List<String>(dictionaryRows.keySet());
        dictionaryIds.sort();
        for (String placeholderId : dictionaryIds) {
            PlaceholderRow row = dictionaryRows.get(placeholderId);
            if (String.isBlank(row.bannerType)) {
                skippedIds.add(placeholderId);
                continue;
            }
            upsertedIds.add(placeholderId);
            upsertItems.add(buildDeItem(row));
        }
        pushRows(upsertItems);

        Set<String> syncedIds = new Set<String>(upsertedIds);
        List<String> deletedIds = new List<String>();
        for (String placeholderId : deRows.keySet()) {
            if (!syncedIds.contains(placeholderId)) {
                deletedIds.add(placeholderId);
            }
        }
        deletedIds.sort();
        deleteRows(deletedIds);

        SyncResult result = new SyncResult();
        result.dictionaryCount = dictionaryRows.size();
        result.skippedCount = skippedIds.size();
        result.deCountBefore = deRows.size();
        result.upsertedCount = upsertedIds.size();
        result.deletedCount = deletedIds.size();
        result.upsertedPlaceholderIds = upsertedIds;
        result.deletedPlaceholderIds = deletedIds;
        result.skippedPlaceholderIds = skippedIds;
        return result;
    }

    @TestVisible
    private static Map<String, PlaceholderRow> loadDictionaryPlaceholders() {
        Map<String, PlaceholderRow> rows = new Map<String, PlaceholderRow>();
        for (Channel_Banner_Placement__c placement : [
            SELECT Name, LastModifiedDate, App_Screen__c, Banner_Type__r.Name,
                Product_Family_Dict__r.Name, Position_Description__c,
                Impact_Campaign_Score_Logic__c
            FROM Channel_Banner_Placement__c
            WHERE Name != null
        ]) {
            String placeholderId = placement.Name == null ? '' : placement.Name.trim();
            if (String.isBlank(placeholderId)) {
                continue;
            }
            PlaceholderRow existing = rows.get(placeholderId);
            if (existing != null && existing.updatedAt != null
                && placement.LastModifiedDate <= existing.updatedAt) {
                continue;
            }
            PlaceholderRow row = new PlaceholderRow();
            row.placeholderId = clip(placeholderId, 100);
            row.bannerType = resolveBannerType(
                placement.Banner_Type__r == null ? null : placement.Banner_Type__r.Name,
                placeholderId
            );
            row.appScreen = clip(placement.App_Screen__c, 80);
            row.productFamily = clip(
                placement.Product_Family_Dict__r == null ? null : placement.Product_Family_Dict__r.Name,
                255
            );
            row.positionDescription = clip(placement.Position_Description__c, 500);
            row.isMainChannel = placement.Impact_Campaign_Score_Logic__c == true;
            row.updatedAt = placement.LastModifiedDate;
            rows.put(placeholderId, row);
        }
        return rows;
    }

    /**
     * Content Center filters placeholders by bannerType keys such as mainBanner.
     * Prefer the Dictionary Banner Type name. When Type is blank, infer the key
     * from the Placeholder ID suffix used by the current Dictionary IDs.
     */
    @TestVisible
    private static String resolveBannerType(String typeName, String placeholderId) {
        String mapped = mapBannerTypeName(typeName);
        if (String.isNotBlank(mapped)) {
            return mapped;
        }
        return inferBannerTypeFromPlaceholderId(placeholderId);
    }

    @TestVisible
    private static String mapBannerTypeName(String typeName) {
        if (String.isBlank(typeName)) {
            return null;
        }
        String normalized = typeName.trim().toLowerCase().replace('_', ' ').replace('-', ' ');
        normalized = normalized.replaceAll('\\s+', ' ');
        if (normalized == 'mainbanner' || normalized == 'main banner') {
            return 'mainBanner';
        }
        if (normalized == 'photobanner' || normalized == 'photo banner') {
            return 'photoBanner';
        }
        if (normalized == 'vasbanner' || normalized == 'vas banner' || normalized == 'vas') {
            return 'vasBanner';
        }
        if (normalized == 'smallbanner' || normalized == 'small banner') {
            return 'smallBanner';
        }
        if (normalized == 'storycard' || normalized == 'story card' || normalized == 'story') {
            return 'storyCard';
        }
        if (normalized == 'inappmodal' || normalized == 'in app modal' || normalized == 'inapp modal') {
            return 'inAppModal';
        }
        return null;
    }

    @TestVisible
    private static String inferBannerTypeFromPlaceholderId(String placeholderId) {
        if (String.isBlank(placeholderId)) {
            return null;
        }
        String id = placeholderId.trim().toUpperCase();
        if (id.endsWith('_MAIN')) {
            return 'mainBanner';
        }
        if (id.endsWith('_PHOTO')) {
            return 'photoBanner';
        }
        if (id.endsWith('_VAS')) {
            return 'vasBanner';
        }
        if (id.endsWith('_SMALL')) {
            return 'smallBanner';
        }
        if (id.endsWith('_STORY')) {
            return 'storyCard';
        }
        if (id.endsWith('_MODAL') || id.contains('INAPP')) {
            return 'inAppModal';
        }
        return null;
    }

    private static Map<String, Object> buildDeItem(PlaceholderRow row) {
        return new Map<String, Object>{
            'PlaceholderId' => row.placeholderId,
            'Label' => row.placeholderId,
            'BannerType' => row.bannerType,
            'AppScreen' => row.appScreen,
            'ProductFamily' => row.productFamily,
            'PositionDescription' => row.positionDescription,
            'IsMainChannel' => row.isMainChannel == true,
            'IsActive' => true,
            'InLibrary' => true,
            'UpdatedAt' => formatMceDatetime(row.updatedAt)
        };
    }

    private static String clip(String value, Integer maxLen) {
        if (value == null) {
            return '';
        }
        String trimmed = value.trim();
        return trimmed.length() > maxLen ? trimmed.left(maxLen) : trimmed;
    }

    private static String findDataExtensionId() {
        String endpoint = MarketingCloudApi.REST + '/data/v1/customobjects?$search='
            + EncodingUtil.urlEncode(DATA_EXTENSION_KEY, 'UTF-8');
        Map<String, Object> body = sendJson(authorized(endpoint, 'GET', null));
        List<Object> items = (List<Object>) body.get('items');
        if (items != null) {
            for (Object itemValue : items) {
                Map<String, Object> item = (Map<String, Object>) itemValue;
                String key = (String) item.get('key');
                String name = (String) item.get('name');
                if (DATA_EXTENSION_KEY.equals(key)
                    || DATA_EXTENSION_KEY.equals(name)) {
                    String id = (String) item.get('id');
                    if (String.isNotBlank(id)) {
                        return id;
                    }
                }
            }
        }
        throw new CalloutException(
            'Data extension ' + DATA_EXTENSION_KEY + ' was not found.'
        );
    }

    private static Map<String, Map<String, String>> fetchAllRows(String dataExtensionId) {
        Map<String, Map<String, String>> rows = new Map<String, Map<String, String>>();
        Integer page = 1;
        while (page <= MAX_PAGES) {
            String endpoint = MarketingCloudApi.REST + '/data/v1/customobjectdata/'
                + dataExtensionId
                + '/rowset?$page=' + page
                + '&$pageSize=' + PAGE_SIZE;
            Map<String, Object> body = sendJson(authorized(endpoint, 'GET', null));
            List<Object> items = (List<Object>) body.get('items');
            List<Object> pageItems = items == null ? new List<Object>() : items;
            for (Object itemValue : pageItems) {
                Map<String, String> row = flattenRow((Map<String, Object>) itemValue);
                String placeholderId = row.get('placeholderid');
                if (String.isNotBlank(placeholderId)) {
                    rows.put(placeholderId, row);
                }
            }
            if (pageItems.size() < PAGE_SIZE) {
                break;
            }
            page++;
        }
        return rows;
    }

    private static void pushRows(List<Object> items) {
        if (items == null || items.isEmpty()) {
            return;
        }
        for (Integer start = 0; start < items.size(); start += UPSERT_CHUNK) {
            Integer endIndex = Math.min(start + UPSERT_CHUNK, items.size());
            List<Object> chunk = new List<Object>();
            for (Integer index = start; index < endIndex; index++) {
                chunk.add(items[index]);
            }
            String endpoint = MarketingCloudApi.REST + '/data/v1/async/dataextensions/key:'
                + EncodingUtil.urlEncode(DATA_EXTENSION_KEY, 'UTF-8')
                + '/rows';
            String payload = JSON.serialize(new Map<String, Object>{ 'items' => chunk });
            lastUpsertBody = payload;
            HttpResponse res = authorized(
                endpoint,
                'PUT',
                payload
            );
            if (res.getStatusCode() < 200 || res.getStatusCode() >= 300) {
                throw new CalloutException(
                    'CC_App_Placeholders upsert failed (' + res.getStatusCode() + '): ' + res.getBody()
                );
            }
        }
    }

    /**
     * REST row delete returns 404 for CC_Banner_Intents, so deletes go through
     * MarketingCloudApi.SOAP, the same Copy Center SOAP named credential.
     */
    private static void deleteRows(List<String> placeholderIds) {
        if (placeholderIds == null || placeholderIds.isEmpty()) {
            return;
        }
        String objectsXml = '';
        for (String placeholderId : placeholderIds) {
            objectsXml += '<Objects xsi:type="DataExtensionObject">'
                + '<CustomerKey>' + DATA_EXTENSION_KEY + '</CustomerKey>'
                + '<Keys><Key><Name>PlaceholderId</Name><Value>' + escapeXml(placeholderId) + '</Value></Key></Keys>'
                + '</Objects>';
        }
        String envelope = ''
            + '<?xml version="1.0" encoding="UTF-8"?>'
            + '<s:Envelope xmlns:s="http://www.w3.org/2003/05/soap-envelope" xmlns:a="http://schemas.xmlsoap.org/ws/2004/08/addressing" xmlns:u="http://docs.oasis-open.org/wss/2004/01/oasis-200401-wss-wssecurity-utility-1.0.xsd">'
            + '<s:Header>'
            + '<a:Action s:mustUnderstand="1">Delete</a:Action>'
            + '<a:To s:mustUnderstand="1">' + escapeXml(MarketingCloudApi.soapServiceUrl()) + '</a:To>'
            + '<fueloauth xmlns="http://exacttarget.com">' + MarketingCloudApi.SOAP_TOKEN + '</fueloauth>'
            + '</s:Header>'
            + '<s:Body xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns:xsd="http://www.w3.org/2001/XMLSchema">'
            + '<DeleteRequest xmlns="http://exacttarget.com/wsdl/partnerAPI">'
            + '<Options></Options>'
            + objectsXml
            + '</DeleteRequest>'
            + '</s:Body>'
            + '</s:Envelope>';
        HttpRequest req = new HttpRequest();
        req.setMethod('POST');
        req.setEndpoint(MarketingCloudApi.SOAP);
        req.setHeader('Content-Type', 'text/xml; charset=UTF-8');
        req.setHeader('SOAPAction', 'Delete');
        req.setTimeout(120000);
        req.setBody(envelope);
        HttpResponse res = new Http().send(req);
        if (res.getStatusCode() < 200 || res.getStatusCode() >= 300) {
            throw new CalloutException(
                'CC_App_Placeholders SOAP delete failed (' + res.getStatusCode() + '): ' + res.getBody()
            );
        }
        String body = res.getBody() == null ? '' : res.getBody();
        if (body.contains('<StatusCode>Error</StatusCode>')
            || body.contains('<OverallStatus>Error</OverallStatus>')
            || body.contains('<OverallStatus>Has Error</OverallStatus>')
            || !body.contains('<OverallStatus>OK</OverallStatus>')) {
            throw new CalloutException('CC_App_Placeholders SOAP delete returned errors: ' + body.left(2000));
        }
    }

    private static String escapeXml(String value) {
        if (value == null) {
            return '';
        }
        return value.replace('&', '&amp;')
            .replace('<', '&lt;')
            .replace('>', '&gt;')
            .replace('"', '&quot;')
            .replace('\'', '&apos;');
    }

    private static HttpResponse authorized(String endpoint, String method, String body) {
        HttpRequest req = new HttpRequest();
        req.setEndpoint(endpoint);
        req.setMethod(method);
        req.setTimeout(120000);
        if (body != null) {
            req.setHeader('Content-Type', 'application/json');
            req.setBody(body);
        }
        return new Http().send(req);
    }

    private static Map<String, Object> sendJson(HttpResponse res) {
        if (res.getStatusCode() < 200 || res.getStatusCode() >= 300) {
            throw new CalloutException(
                'Marketing Cloud request failed (' + res.getStatusCode() + '): ' + res.getBody()
            );
        }
        if (String.isBlank(res.getBody())) {
            return new Map<String, Object>();
        }
        return (Map<String, Object>) JSON.deserializeUntyped(res.getBody());
    }

    private static Map<String, String> flattenRow(Map<String, Object> item) {
        Map<String, String> row = new Map<String, String>();
        absorb(row, (Map<String, Object>) item.get('values'));
        absorb(row, (Map<String, Object>) item.get('keys'));
        return row;
    }

    private static void absorb(Map<String, String> row, Map<String, Object> source) {
        if (source == null) {
            return;
        }
        for (String key : source.keySet()) {
            Object value = source.get(key);
            if (value == null) {
                continue;
            }
            row.put(key.toLowerCase(), value instanceof String ? (String) value : String.valueOf(value));
        }
    }

    private static String formatMceDatetime(Datetime value) {
        if (value == null) {
            return null;
        }
        return value.formatGmt('M/d/yyyy h:mm:ss a');
    }
}
