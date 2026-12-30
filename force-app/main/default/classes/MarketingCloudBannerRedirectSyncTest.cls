@IsTest
private class MarketingCloudBannerRedirectSyncTest {
    private class RedirectMock implements HttpCalloutMock {
        public List<String> calls = new List<String>();
        public List<String> bodies = new List<String>();
        public String rowsetJson;

        public RedirectMock(String rowsetJson) {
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
                res.setBody('{"requestId":"req-redirects"}');
            } else if (endpoint.contains('/customobjects')) {
                res.setStatusCode(200);
                res.setBody(
                    '{"count":1,"items":[{"id":"app-redirects-de-id","key":"CC_App_Redirects","name":"CC_App_Redirects"}]}'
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
        MarketingCloudBannerRedirectSync.skipEnqueue = true;
        Id bannerChannelId = channelId();
        Channel_Banner_Redirect_Target__c screen = new Channel_Banner_Redirect_Target__c(
            Name = 'History',
            Channel__c = bannerChannelId
        );
        insert screen;
        insert new List<Channel_Banner_Redirect__c>{
            new Channel_Banner_Redirect__c(
                Name = 'web_SHOW_HISTORY',
                Channel__c = bannerChannelId,
                Redirect_Target__c = screen.Id
            ),
            new Channel_Banner_Redirect__c(Name = 'web_incoming-transfer', Channel__c = bannerChannelId),
            new Channel_Banner_Redirect__c(Name = 'web_incoming-transfer', Channel__c = bannerChannelId)
        };

        RedirectMock mock = new RedirectMock(
            '{"count":2,"page":1,"pageSize":2500,"items":['
                + '{"keys":{"technicalid":"web_SHOW_HISTORY"},"values":{"label":"web_SHOW_HISTORY","isactive":"True","inlibrary":"True"}},'
                + '{"keys":{"technicalid":"web_OLD"},"values":{"label":"web_OLD","isactive":"True","inlibrary":"True"}}'
                + ']}'
        );
        Test.setMock(HttpCalloutMock.class, mock);

        Test.startTest();
        MarketingCloudBannerRedirectSync.SyncResult result = MarketingCloudBannerRedirectSync.reconcileAll();
        Test.stopTest();

        System.assertEquals(2, result.dictionaryCount, 'Duplicate redirect names collapse to one DE row');
        System.assertEquals(2, result.deCountBefore);
        System.assertEquals(2, result.upsertedCount);
        System.assertEquals(1, result.deletedCount);
        System.assertEquals(new List<String>{ 'web_OLD' }, result.deletedTechnicalIds);

        String putBody = MarketingCloudBannerRedirectSync.lastUpsertBody;
        System.assertNotEquals(null, putBody, String.join(mock.calls, ' | '));
        System.assert(putBody.contains('"TechnicalId":"web_SHOW_HISTORY"'), putBody);
        System.assert(putBody.contains('"WebsiteScreen":"History"'), putBody);
        System.assert(putBody.contains('"TechnicalId":"web_incoming-transfer"'), putBody);
        System.assert(putBody.contains('"IsActive":true'), putBody);
        System.assert(putBody.contains('"InLibrary":true'), putBody);

        Boolean soapHasOld = false;
        for (String body : mock.bodies) {
            if (body != null && body.contains('<Value>web_OLD</Value>')) {
                soapHasOld = true;
            }
        }
        System.assertEquals(true, soapHasOld);
        System.assert(
            mock.calls.contains(
                'PUT ' + MarketingCloudApi.REST + '/data/v1/async/dataextensions/key:CC_App_Redirects/rows'
            ),
            String.join(mock.calls, '\n')
        );
    }

    @IsTest
    static void triggerReconcilesAfterInsert() {
        Id bannerChannelId = channelId();
        RedirectMock mock = new RedirectMock(
            '{"count":0,"page":1,"pageSize":2500,"items":[]}'
        );
        Test.setMock(HttpCalloutMock.class, mock);

        Test.startTest();
        insert new Channel_Banner_Redirect__c(
            Name = 'web_SHOW_SETTINGS',
            Channel__c = bannerChannelId
        );
        Test.stopTest();

        Boolean sawPut = false;
        for (String call : mock.calls) {
            if (call.startsWith('PUT ') && call.contains('CC_App_Redirects')) {
                sawPut = true;
            }
        }
        System.assertEquals(true, sawPut, String.join(mock.calls, '\n'));
        System.assert(
            MarketingCloudBannerRedirectSync.lastUpsertBody.contains('"TechnicalId":"web_SHOW_SETTINGS"'),
            MarketingCloudBannerRedirectSync.lastUpsertBody
        );
    }

    @IsTest
    static void dictionaryControllerSavesRedirectAndScreen() {
        MarketingCloudBannerRedirectSync.skipEnqueue = true;
        Id bannerChannelId = channelId();
        Id targetId = MarketingDictionaryManagerController.saveRedirectTarget(
            JSON.serialize(new Map<String, Object>{
                'Name' => 'Settings',
                'Channel__c' => bannerChannelId
            })
        );
        MarketingDictionaryManagerController.saveBannerRedirectsBulk(
            JSON.serialize(new List<Object>{
                new Map<String, Object>{
                    'Name' => 'web_SHOW_SETTINGS',
                    'Channel__c' => bannerChannelId,
                    'Redirect_Target__c' => targetId
                }
            })
        );

        List<Channel_Banner_Redirect_Target__c> targets = MarketingDictionaryManagerController.getBannerRedirectTargets();
        List<Channel_Banner_Redirect__c> redirects = MarketingDictionaryManagerController.getBannerRedirectRecords();
        System.assertEquals(1, targets.size());
        System.assertEquals('Settings', targets[0].Name);
        System.assertEquals(1, redirects.size());
        System.assertEquals('web_SHOW_SETTINGS', redirects[0].Name);
        System.assertEquals(targetId, redirects[0].Redirect_Target__c);
        MarketingDictionaryManagerController.deleteBannerRedirect(redirects[0].Id);
        System.assertEquals(0, [SELECT COUNT() FROM Channel_Banner_Redirect__c WHERE Channel__c = :bannerChannelId]);
        MarketingDictionaryManagerController.deleteRedirectTarget(targetId);
        System.assertEquals(0, [SELECT COUNT() FROM Channel_Banner_Redirect_Target__c WHERE Id = :targetId]);
    }

    @IsTest
    static void renamingWebsiteScreenUpdatesDataExtension() {
        Id bannerChannelId = channelId();
        Channel_Banner_Redirect_Target__c screen = new Channel_Banner_Redirect_Target__c(
            Name = 'History',
            Channel__c = bannerChannelId
        );
        insert screen;
        MarketingCloudBannerRedirectSync.skipEnqueue = true;
        insert new Channel_Banner_Redirect__c(
            Name = 'web_SHOW_HISTORY',
            Channel__c = bannerChannelId,
            Redirect_Target__c = screen.Id
        );
        MarketingCloudBannerRedirectSync.skipEnqueue = false;

        RedirectMock mock = new RedirectMock('{"count":0,"page":1,"pageSize":2500,"items":[]}');
        Test.setMock(HttpCalloutMock.class, mock);

        Test.startTest();
        screen.Name = 'Account History';
        update screen;
        Test.stopTest();

        System.assert(
            MarketingCloudBannerRedirectSync.lastUpsertBody != null
                && MarketingCloudBannerRedirectSync.lastUpsertBody.contains('"WebsiteScreen":"Account History"'),
            MarketingCloudBannerRedirectSync.lastUpsertBody
        );
    }
}
