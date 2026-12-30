@IsTest
private class MarketingCloudBannerPlaceholderSyncTest {
    private class PlaceholderMock implements HttpCalloutMock {
        public List<String> calls = new List<String>();
        public List<String> bodies = new List<String>();
        public String rowsetJson;

        public PlaceholderMock(String rowsetJson) {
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
                res.setBody('{"requestId":"req-placeholders"}');
            } else if (endpoint.contains('/customobjects')) {
                res.setStatusCode(200);
                res.setBody(
                    '{"count":1,"items":[{"id":"app-placeholders-de-id","key":"CC_App_Placeholders","name":"CC_App_Placeholders"}]}'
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
    static void mapsDictionaryTypeNamesAndPlaceholderSuffixes() {
        System.assertEquals('mainBanner', MarketingCloudBannerPlaceholderSync.mapBannerTypeName('Main Banner'));
        System.assertEquals('photoBanner', MarketingCloudBannerPlaceholderSync.mapBannerTypeName('Photo Banner'));
        System.assertEquals('vasBanner', MarketingCloudBannerPlaceholderSync.mapBannerTypeName('VAS'));
        System.assertEquals('smallBanner', MarketingCloudBannerPlaceholderSync.mapBannerTypeName('smallBanner'));
        System.assertEquals('storyCard', MarketingCloudBannerPlaceholderSync.mapBannerTypeName('Story Card'));
        System.assertEquals('inAppModal', MarketingCloudBannerPlaceholderSync.mapBannerTypeName('In-App Modal'));
        System.assertEquals(null, MarketingCloudBannerPlaceholderSync.mapBannerTypeName('Unknown'));
        System.assertEquals(
            'mainBanner',
            MarketingCloudBannerPlaceholderSync.resolveBannerType(null, 'PH_HOME_MAIN')
        );
        System.assertEquals(
            'photoBanner',
            MarketingCloudBannerPlaceholderSync.resolveBannerType('—', 'PH_HOME_PHOTO')
        );
        System.assertEquals(
            'smallBanner',
            MarketingCloudBannerPlaceholderSync.resolveBannerType('Main Banner', 'PH_HOME_SMALL'),
            'A known Dictionary type wins over the ID suffix'
        );
        System.assertEquals(
            null,
            MarketingCloudBannerPlaceholderSync.resolveBannerType(null, 'PH_UNKNOWN')
        );
    }

    @IsTest
    static void reconcileMapsDictionaryRowsAndDeletesDeOnlyRows() {
        MarketingCloudBannerPlaceholderSync.skipEnqueue = true;
        Id bannerChannelId = channelId();
        insert new List<Channel_Banner_Placement__c>{
            new Channel_Banner_Placement__c(
                Name = 'PH_HOME_MAIN',
                Channel__c = bannerChannelId,
                App_Screen__c = 'Home',
                Position_Description__c = 'Hero',
                Impact_Campaign_Score_Logic__c = true
            ),
            new Channel_Banner_Placement__c(
                Name = 'PH_HOME_PHOTO',
                Channel__c = bannerChannelId,
                App_Screen__c = 'Home'
            ),
            new Channel_Banner_Placement__c(
                Name = 'PH_UNKNOWN',
                Channel__c = bannerChannelId
            )
        };

        PlaceholderMock mock = new PlaceholderMock(
            '{"count":2,"page":1,"pageSize":2500,"items":['
                + '{"keys":{"placeholderid":"PH_HOME_MAIN"},"values":{"label":"PH_HOME_MAIN","bannertype":"mainBanner","isactive":"True","inlibrary":"True"}},'
                + '{"keys":{"placeholderid":"PH_OLD"},"values":{"label":"PH_OLD","bannertype":"mainBanner","isactive":"True","inlibrary":"True"}}'
                + ']}'
        );
        Test.setMock(HttpCalloutMock.class, mock);

        Test.startTest();
        MarketingCloudBannerPlaceholderSync.SyncResult result = MarketingCloudBannerPlaceholderSync.reconcileAll();
        Test.stopTest();

        System.assertEquals(3, result.dictionaryCount);
        System.assertEquals(1, result.skippedCount);
        System.assertEquals(new List<String>{ 'PH_UNKNOWN' }, result.skippedPlaceholderIds);
        System.assertEquals(2, result.deCountBefore);
        System.assertEquals(2, result.upsertedCount);
        System.assertEquals(1, result.deletedCount);
        System.assertEquals(new List<String>{ 'PH_OLD' }, result.deletedPlaceholderIds);
        System.assert(result.upsertedPlaceholderIds.contains('PH_HOME_MAIN'));
        System.assert(result.upsertedPlaceholderIds.contains('PH_HOME_PHOTO'));

        String putBody = MarketingCloudBannerPlaceholderSync.lastUpsertBody;
        System.assertNotEquals(null, putBody, String.join(mock.calls, ' | '));
        System.assert(putBody.contains('"PlaceholderId":"PH_HOME_MAIN"'), putBody);
        System.assert(putBody.contains('"BannerType":"mainBanner"'), putBody);
        System.assert(putBody.contains('"AppScreen":"Home"'), putBody);
        System.assert(putBody.contains('"PositionDescription":"Hero"'), putBody);
        System.assert(putBody.contains('"IsMainChannel":true'), putBody);
        System.assert(putBody.contains('"BannerType":"photoBanner"'), putBody);
        System.assert(putBody.contains('"IsActive":true'), putBody);
        System.assert(putBody.contains('"InLibrary":true'), putBody);
        System.assert(!putBody.contains('PH_UNKNOWN'), putBody);

        Boolean deletedOld = false;
        for (String call : mock.calls) {
            if (call.startsWith('POST ') && call.contains(MarketingCloudApi.SOAP)) {
                deletedOld = true;
            }
        }
        System.assertEquals(true, deletedOld);
        Boolean soapHasOld = false;
        for (String body : mock.bodies) {
            if (body != null && body.contains('<Value>PH_OLD</Value>')) {
                soapHasOld = true;
            }
        }
        System.assertEquals(true, soapHasOld);
        System.assert(
            mock.calls.contains(
                'PUT ' + MarketingCloudApi.REST + '/data/v1/async/dataextensions/key:CC_App_Placeholders/rows'
            ),
            String.join(mock.calls, '\n')
        );
    }

    @IsTest
    static void triggerReconcilesAfterInsertAndDelete() {
        Id bannerChannelId = channelId();
        PlaceholderMock mock = new PlaceholderMock(
            '{"count":1,"page":1,"pageSize":2500,"items":['
                + '{"keys":{"placeholderid":"PH_OLD"},"values":{"label":"PH_OLD","bannertype":"mainBanner","isactive":"True","inlibrary":"True"}}'
                + ']}'
        );
        Test.setMock(HttpCalloutMock.class, mock);

        Test.startTest();
        insert new Channel_Banner_Placement__c(
            Name = 'PH_HOME_MAIN',
            Channel__c = bannerChannelId
        );
        Test.stopTest();

        Boolean sawPut = false;
        Boolean sawDelete = false;
        for (String call : mock.calls) {
            if (call.startsWith('PUT ') && call.contains('CC_App_Placeholders')) {
                sawPut = true;
            }
            if (call.startsWith('POST ') && call.contains(MarketingCloudApi.SOAP)) {
                sawDelete = true;
            }
        }
        System.assertEquals(true, sawPut, String.join(mock.calls, '\n'));
        System.assertEquals(true, sawDelete, String.join(mock.calls, '\n'));
        System.assert(
            MarketingCloudBannerPlaceholderSync.lastUpsertBody.contains('"PlaceholderId":"PH_HOME_MAIN"'),
            MarketingCloudBannerPlaceholderSync.lastUpsertBody
        );
    }

    @IsTest
    static void triggerDeletesDeRowWhenLastDictionaryPlaceholderIsRemoved() {
        MarketingCloudBannerPlaceholderSync.skipEnqueue = true;
        Id bannerChannelId = channelId();
        Channel_Banner_Placement__c placement = new Channel_Banner_Placement__c(
            Name = 'PH_HOME_MAIN',
            Channel__c = bannerChannelId
        );
        insert placement;
        MarketingCloudBannerPlaceholderSync.skipEnqueue = false;

        PlaceholderMock mock = new PlaceholderMock(
            '{"count":1,"page":1,"pageSize":2500,"items":['
                + '{"keys":{"placeholderid":"PH_HOME_MAIN"},"values":{"label":"PH_HOME_MAIN","bannertype":"mainBanner","isactive":"True","inlibrary":"True"}}'
                + ']}'
        );
        Test.setMock(HttpCalloutMock.class, mock);

        Test.startTest();
        delete placement;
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
