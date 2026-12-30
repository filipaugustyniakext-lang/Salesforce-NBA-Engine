@IsTest
private class MarketingCloudBannerIntentSyncTest {
    private class IntentMock implements HttpCalloutMock {
        public List<String> calls = new List<String>();
        public List<String> bodies = new List<String>();
        public String rowsetJson;

        public IntentMock(String rowsetJson) {
            this.rowsetJson = rowsetJson;
        }

        public HttpResponse respond(HttpRequest req) {
            calls.add(req.getMethod() + ' ' + req.getEndpoint());
            if (req.getBody() != null) {
                bodies.add(req.getBody());
            }
            HttpResponse res = new HttpResponse();
            res.setHeader('Content-Type', 'application/json');
            String endpoint = req.getEndpoint();
            if (endpoint.contains('/platform/v1/endpoints/soap')) {
                res.setStatusCode(200);
                res.setBody('{"url":"https://mc-example.soap.marketingcloudapis.com/Service.asmx"}');
            } else if (endpoint.contains('Service.asmx') || endpoint == MarketingCloudApi.SOAP) {
                res.setHeader('Content-Type', 'text/xml');
                res.setStatusCode(200);
                res.setBody(
                    '<?xml version="1.0" encoding="utf-8"?>'
                    + '<soap:Envelope xmlns:soap="http://www.w3.org/2003/05/soap-envelope">'
                    + '<soap:Body><DeleteResponse xmlns="http://exacttarget.com/wsdl/partnerAPI">'
                    + '<OverallStatus>OK</OverallStatus>'
                    + '</DeleteResponse></soap:Body></soap:Envelope>'
                );
            } else if (req.getMethod() == 'PUT' && endpoint.contains('/async/dataextensions/')) {
                res.setStatusCode(202);
                res.setBody('{"requestId":"req-intents"}');
            } else if (endpoint.contains('/customobjects')) {
                res.setStatusCode(200);
                res.setBody(
                    '{"count":1,"items":[{"id":"banner-intents-de-id","key":"CC_Banner_Intents","name":"CC_Banner_Intents"}]}'
                );
            } else if (endpoint.contains('/rowset')) {
                res.setStatusCode(200);
                res.setBody(rowsetJson);
            } else {
                res.setStatusCode(500);
                res.setBody('{"message":"unexpected"}');
            }
            return res;
        }
    }

    private static Id channelId() {
        Id channelRt = Schema.SObjectType.Marketing_Dictionary__c
            .getRecordTypeInfosByDeveloperName()
            .get('Channel')
            .getRecordTypeId();
        Marketing_Dictionary__c channel = new Marketing_Dictionary__c(
            Name = 'Banner',
            RecordTypeId = channelRt,
            Is_Active__c = true
        );
        insert channel;
        return channel.Id;
    }

    @IsTest
    static void reconcileMapsDictionaryNamesAndDeletesDeOnlyRows() {
        MarketingCloudBannerIntentSync.skipEnqueue = true;
        Id bannerChannelId = channelId();
        insert new List<Channel_Banner_Intent__c>{
            new Channel_Banner_Intent__c(Name = 'SHOW_DASHBOARD', Channel__c = bannerChannelId),
            new Channel_Banner_Intent__c(Name = 'SHOW_TRANSACTION_DETAIL', Channel__c = bannerChannelId),
            new Channel_Banner_Intent__c(Name = 'SHOW_TRANSACTION_DETAILS', Channel__c = bannerChannelId),
            new Channel_Banner_Intent__c(Name = 'DEP_!', Channel__c = bannerChannelId),
            new Channel_Banner_Intent__c(Name = 'testd', Channel__c = bannerChannelId),
            new Channel_Banner_Intent__c(Name = 'testd', Channel__c = bannerChannelId)
        };

        IntentMock mock = new IntentMock(
            '{"count":3,"page":1,"pageSize":2500,"items":['
                + '{"keys":{"technicalid":"SHOW_DASHBOARD"},"values":{"label":"SHOW_DASHBOARD","isactive":"True","inlibrary":"True"}},'
                + '{"keys":{"technicalid":"SHOW_TRANSACTION_DETAILS"},"values":{"label":"SHOW_TRANSACTION_DETAILS","isactive":"True","inlibrary":"True"}},'
                + '{"keys":{"technicalid":"TEST25"},"values":{"label":"TEST25","isactive":"True","inlibrary":"True"}}'
                + ']}'
        );
        Test.setMock(HttpCalloutMock.class, mock);

        Test.startTest();
        MarketingCloudBannerIntentSync.SyncResult result = MarketingCloudBannerIntentSync.reconcileAll();
        Test.stopTest();

        System.assertEquals(5, result.dictionaryCount, 'Duplicate testd names collapse to one DE row');
        System.assertEquals(3, result.deCountBefore);
        System.assertEquals(5, result.upsertedCount);
        System.assertEquals(1, result.deletedCount);
        System.assertEquals(new List<String>{ 'TEST25' }, result.deletedTechnicalIds);
        System.assert(result.upsertedTechnicalIds.contains('SHOW_TRANSACTION_DETAIL'));
        System.assert(result.upsertedTechnicalIds.contains('SHOW_TRANSACTION_DETAILS'));
        System.assert(result.upsertedTechnicalIds.contains('DEP_!'));
        System.assert(result.upsertedTechnicalIds.contains('testd'));

        String putBody = MarketingCloudBannerIntentSync.lastUpsertBody;
        Boolean deletedTest25 = false;
        for (String call : mock.calls) {
            System.assert(
                call.contains(MarketingCloudApi.REST) || call.contains(MarketingCloudApi.SOAP),
                call
            );
            if (call.startsWith('POST ') && call.contains(MarketingCloudApi.SOAP)) {
                deletedTest25 = true;
            }
        }
        System.assertNotEquals(null, putBody, String.join(mock.calls, ' | '));
        System.assert(putBody.contains('"TechnicalId":"DEP_!"'), putBody);
        System.assert(putBody.contains('"Label":"DEP_!"'), putBody);
        System.assert(putBody.contains('"IsActive":true'), putBody);
        System.assert(putBody.contains('"InLibrary":true'), putBody);
        System.assert(putBody.contains('"TechnicalId":"testd"'), putBody);
        System.assertEquals(true, deletedTest25);
        Boolean soapHasTest25 = false;
        for (String body : mock.bodies) {
            if (body != null && body.contains('<Value>TEST25</Value>')) {
                soapHasTest25 = true;
            }
        }
        System.assertEquals(true, soapHasTest25);
        System.assert(
            mock.calls.contains(
                'PUT ' + MarketingCloudApi.REST + '/data/v1/async/dataextensions/key:CC_Banner_Intents/rows'
            ),
            String.join(mock.calls, '\n')
        );
    }

    @IsTest
    static void triggerReconcilesAfterInsertAndDelete() {
        Id bannerChannelId = channelId();
        IntentMock mock = new IntentMock(
            '{"count":1,"page":1,"pageSize":2500,"items":['
                + '{"keys":{"technicalid":"TEST_INTENT"},"values":{"label":"TEST_INTENT","isactive":"True","inlibrary":"True"}}'
                + ']}'
        );
        Test.setMock(HttpCalloutMock.class, mock);

        Test.startTest();
        insert new Channel_Banner_Intent__c(
            Name = 'SHOW_DASHBOARD',
            Channel__c = bannerChannelId
        );
        Test.stopTest();

        Boolean sawPut = false;
        Boolean sawDelete = false;
        for (String call : mock.calls) {
            if (call.startsWith('PUT ') && call.contains('CC_Banner_Intents')) {
                sawPut = true;
            }
            if (call.startsWith('POST ') && call.contains(MarketingCloudApi.SOAP)) {
                sawDelete = true;
            }
        }
        System.assertEquals(true, sawPut, String.join(mock.calls, '\n'));
        System.assertEquals(true, sawDelete, String.join(mock.calls, '\n'));
        System.assert(
            MarketingCloudBannerIntentSync.lastUpsertBody.contains('"TechnicalId":"SHOW_DASHBOARD"'),
            MarketingCloudBannerIntentSync.lastUpsertBody
        );
    }

    @IsTest
    static void triggerDeletesDeRowWhenLastDictionaryIntentIsRemoved() {
        MarketingCloudBannerIntentSync.skipEnqueue = true;
        Id bannerChannelId = channelId();
        Channel_Banner_Intent__c intent = new Channel_Banner_Intent__c(
            Name = 'SHOW_DASHBOARD',
            Channel__c = bannerChannelId
        );
        insert intent;
        MarketingCloudBannerIntentSync.skipEnqueue = false;

        IntentMock mock = new IntentMock(
            '{"count":1,"page":1,"pageSize":2500,"items":['
                + '{"keys":{"technicalid":"SHOW_DASHBOARD"},"values":{"label":"SHOW_DASHBOARD","isactive":"True","inlibrary":"True"}}'
                + ']}'
        );
        Test.setMock(HttpCalloutMock.class, mock);

        Test.startTest();
        delete intent;
        Test.stopTest();

        Boolean sawDelete = false;
        for (String call : mock.calls) {
            if (call.startsWith('POST ') && call.contains(MarketingCloudApi.SOAP)) {
                sawDelete = true;
            }
        }
        System.assertEquals(true, sawDelete, String.join(mock.calls, '\n'));
    }
}
