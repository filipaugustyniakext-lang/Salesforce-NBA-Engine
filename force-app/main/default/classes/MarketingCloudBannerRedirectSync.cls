/**
 * Pushes Dictionary App Redirects to the MCE Data Extension CC_App_Redirects.
 * Dictionary is the source of truth. Reads and upserts use MarketingCloudApi.REST
 * (MarketingCloudEngagementAPI). Row deletes use MarketingCloudApi.SOAP because
 * REST row delete returns 404 for these Content Center Data Extensions. Both
 * named credentials share MarketingCloudEngagementoAuth20.
 */
public without sharing class MarketingCloudBannerRedirectSync {
    @TestVisible
    private static Boolean skipEnqueue = false;
    @TestVisible
    private static String lastUpsertBody;
    private static Boolean reconcileEnqueued = false;

    @TestVisible
    private static final String DATA_EXTENSION_KEY = 'CC_App_Redirects';
    private static final Integer PAGE_SIZE = 2500;
    private static final Integer MAX_PAGES = 20;
    private static final Integer UPSERT_CHUNK = 50;

    public class SyncResult {
        public Integer dictionaryCount;
        public Integer deCountBefore;
        public Integer upsertedCount;
        public Integer deletedCount;
        public List<String> upsertedTechnicalIds;
        public List<String> deletedTechnicalIds;
    }

    /** Queue a full reconcile after Dictionary Redirect DML. Safe to call more than once per transaction. */
    public static void enqueueReconcile() {
        if (skipEnqueue == true || reconcileEnqueued == true) {
            return;
        }
        if (System.isFuture() || System.isBatch() || System.isQueueable()) {
            return;
        }
        reconcileEnqueued = true;
        System.enqueueJob(new MarketingCloudRedirectSyncQueueable());
    }

    /**
     * Makes CC_App_Redirects match Channel_Banner_Redirect__c.
     * Duplicate Dictionary names produce one DE row. Redirect values keep their
     * Dictionary casing. DE rows whose TechnicalId is not in the Dictionary are deleted.
     */
    public static SyncResult reconcileAll() {
        Map<String, DictionaryRedirect> dictionaryRows = loadDictionaryRedirects();
        String dataExtensionId = findDataExtensionId();
        Map<String, Map<String, String>> deRows = fetchAllRows(dataExtensionId);

        List<String> upsertedIds = new List<String>(dictionaryRows.keySet());
        upsertedIds.sort();
        List<Object> upsertItems = new List<Object>();
        for (String technicalId : upsertedIds) {
            upsertItems.add(buildDeItem(technicalId, dictionaryRows.get(technicalId)));
        }
        pushRows(upsertItems);

        List<String> deletedIds = new List<String>();
        for (String technicalId : deRows.keySet()) {
            if (!dictionaryRows.containsKey(technicalId)) {
                deletedIds.add(technicalId);
            }
        }
        deletedIds.sort();
        deleteRows(deletedIds);

        SyncResult result = new SyncResult();
        result.dictionaryCount = dictionaryRows.size();
        result.deCountBefore = deRows.size();
        result.upsertedCount = upsertedIds.size();
        result.deletedCount = deletedIds.size();
        result.upsertedTechnicalIds = upsertedIds;
        result.deletedTechnicalIds = deletedIds;
        return result;
    }

    private class DictionaryRedirect {
        Datetime updatedAt;
        String websiteScreen;
    }

    @TestVisible
    private static Map<String, DictionaryRedirect> loadDictionaryRedirects() {
        Map<String, DictionaryRedirect> rows = new Map<String, DictionaryRedirect>();
        for (Channel_Banner_Redirect__c redirect : [
            SELECT Name, LastModifiedDate, Redirect_Target__r.Name
            FROM Channel_Banner_Redirect__c
            WHERE Name != null
        ]) {
            String technicalId = redirect.Name.trim();
            if (String.isBlank(technicalId)) {
                continue;
            }
            DictionaryRedirect existing = rows.get(technicalId);
            if (existing == null || redirect.LastModifiedDate > existing.updatedAt) {
                DictionaryRedirect row = new DictionaryRedirect();
                row.updatedAt = redirect.LastModifiedDate;
                row.websiteScreen = redirect.Redirect_Target__r == null ? null : redirect.Redirect_Target__r.Name;
                rows.put(technicalId, row);
            }
        }
        return rows;
    }

    private static Map<String, Object> buildDeItem(String technicalId, DictionaryRedirect redirect) {
        return new Map<String, Object>{
            'TechnicalId' => technicalId,
            'Label' => technicalId,
            'WebsiteScreen' => redirect.websiteScreen,
            'IsActive' => true,
            'InLibrary' => true,
            'UpdatedAt' => formatMceDatetime(redirect.updatedAt)
        };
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
                String technicalId = row.get('technicalid');
                if (String.isNotBlank(technicalId)) {
                    rows.put(technicalId, row);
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
                    'CC_App_Redirects upsert failed (' + res.getStatusCode() + '): ' + res.getBody()
                );
            }
        }
    }

    /**
     * REST row delete returns 404 for this Data Extension, so deletes go through
     * MarketingCloudApi.SOAP, the same Copy Center SOAP named credential.
     */
    private static void deleteRows(List<String> technicalIds) {
        if (technicalIds == null || technicalIds.isEmpty()) {
            return;
        }
        String objectsXml = '';
        for (String technicalId : technicalIds) {
            objectsXml += '<Objects xsi:type="DataExtensionObject">'
                + '<CustomerKey>' + DATA_EXTENSION_KEY + '</CustomerKey>'
                + '<Keys><Key><Name>TechnicalId</Name><Value>' + escapeXml(technicalId) + '</Value></Key></Keys>'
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
                'CC_App_Redirects SOAP delete failed (' + res.getStatusCode() + '): ' + res.getBody()
            );
        }
        String body = res.getBody() == null ? '' : res.getBody();
        if (body.contains('<StatusCode>Error</StatusCode>')
            || body.contains('<OverallStatus>Error</OverallStatus>')
            || body.contains('<OverallStatus>Has Error</OverallStatus>')
            || !body.contains('<OverallStatus>OK</OverallStatus>')) {
            throw new CalloutException('CC_App_Redirects SOAP delete returned errors: ' + body.left(2000));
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
