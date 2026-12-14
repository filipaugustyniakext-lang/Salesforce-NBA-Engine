@IsTest
private class CcTagDictionaryRestTest {
    private static CcTagDictionaryRest.TagDictionaryResponse callRest() {
        RestRequest req = new RestRequest();
        req.requestUri = '/services/apexrest/cc/v1/tag-dictionary';
        req.httpMethod = 'GET';
        RestContext.request = req;
        RestContext.response = new RestResponse();
        return CcTagDictionaryRest.getTagDictionary();
    }

    @IsTest
    static void testGetTagDictionaryReturnsSubjectsAndTags() {
        Id productRtId = Schema.SObjectType.Marketing_Dictionary__c
            .getRecordTypeInfosByDeveloperName().get('Product').getRecordTypeId();
        Id tagRtId = Schema.SObjectType.Marketing_Dictionary__c
            .getRecordTypeInfosByDeveloperName().get('Content_Tag').getRecordTypeId();

        insert new List<Marketing_Dictionary__c>{
            new Marketing_Dictionary__c(
                Name = 'Test Mortgage',
                RecordTypeId = productRtId,
                Dictionary_Sub_Type__c = 'Product Family',
                Display_Order__c = 1
            ),
            new Marketing_Dictionary__c(
                Name = 'Friendly',
                RecordTypeId = tagRtId,
                Tag_External_Key__c = 'test_tone_friendly',
                Tag_Code__c = '#tone_friendly',
                Tag_Dimension__c = 'Formality Tone',
                Tag_Description__c = 'Warm tone',
                Tag_Tooltip__c = 'Warm tone tooltip',
                Is_Active__c = true,
                Display_Order__c = 1
            )
        };

        CcTagDictionaryRest.TagDictionaryResponse res = callRest();
        System.assertEquals(true, res.ok);
        System.assert(res.count >= 2, 'Expected both Subject and Content Tag items');

        Boolean foundSubject = false;
        Boolean foundTag = false;
        for (CcTagDictionaryRest.DictionaryEntry item : res.items) {
            if (item.dimension == 'Subject' && item.label == 'Test Mortgage') {
                foundSubject = true;
                System.assertEquals(true, item.isActive);
                System.assertEquals('Product Family', item.category);
            }
            if (item.externalKey == 'test_tone_friendly') {
                foundTag = true;
                System.assertEquals('Formality Tone', item.dimension);
                System.assertEquals('#tone_friendly', item.code);
                System.assertEquals(null, item.category);
                System.assertEquals(null, item.categoryDescription);
            }
        }
        System.assertEquals(true, foundSubject, 'Expected Product Family Subject entry');
        System.assertEquals(true, foundTag, 'Expected Content Tag entry');
    }

    @IsTest
    static void testCategoryFromReferenceWithLegacyFallbackAndShape() {
        Id tagRtId = Schema.SObjectType.Marketing_Dictionary__c
            .getRecordTypeInfosByDeveloperName().get('Content_Tag').getRecordTypeId();
        Id catRtId = Schema.SObjectType.Marketing_Dictionary__c
            .getRecordTypeInfosByDeveloperName().get('Tag_Category').getRecordTypeId();

        Marketing_Dictionary__c cat = new Marketing_Dictionary__c(
            Name = 'EFFORTLESS', RecordTypeId = catRtId, Tag_Dimension__c = 'Value Proposition',
            Tag_Category_Description__c = 'From category record');
        insert cat;

        insert new List<Marketing_Dictionary__c>{
            // referenced: legacy text intentionally different to prove the reference wins
            new Marketing_Dictionary__c(
                Name = 'Fast', RecordTypeId = tagRtId, Tag_External_Key__c = 'vp_fast', Tag_Code__c = '#vp_fast',
                Tag_Dimension__c = 'Value Proposition', Tag_Category_Ref__c = cat.Id,
                Tag_Category__c = 'LEGACY', Tag_Category_Description__c = 'Legacy desc', Is_Active__c = true),
            // legacy only
            new Marketing_Dictionary__c(
                Name = 'Old', RecordTypeId = tagRtId, Tag_External_Key__c = 'vp_old', Tag_Code__c = '#vp_old',
                Tag_Dimension__c = 'Value Proposition',
                Tag_Category__c = 'LEGACY', Tag_Category_Description__c = 'Legacy desc', Is_Active__c = true)
        };

        CcTagDictionaryRest.TagDictionaryResponse res = callRest();
        System.assertEquals(2, res.count, 'Tag_Category records must not be returned as items');

        Map<String, CcTagDictionaryRest.DictionaryEntry> byKey = new Map<String, CcTagDictionaryRest.DictionaryEntry>();
        for (CcTagDictionaryRest.DictionaryEntry e : res.items) {
            byKey.put(e.externalKey, e);
        }
        System.assertEquals('EFFORTLESS', byKey.get('vp_fast').category);
        System.assertEquals('From category record', byKey.get('vp_fast').categoryDescription);
        System.assertEquals('LEGACY', byKey.get('vp_old').category);
        System.assertEquals('Legacy desc', byKey.get('vp_old').categoryDescription);

        // Output shape unchanged: exact JSON key set
        Map<String, Object> asMap = (Map<String, Object>) JSON.deserializeUntyped(JSON.serialize(byKey.get('vp_fast')));
        Set<String> expected = new Set<String>{
            'externalKey', 'coreRecordId', 'dimension', 'subGroup', 'category', 'categoryDescription',
            'code', 'label', 'description', 'tooltipDescription', 'isActive', 'displayOrder', 'sourceUpdatedAt'
        };
        System.assertEquals(expected, asMap.keySet());
        Map<String, Object> top = (Map<String, Object>) JSON.deserializeUntyped(JSON.serialize(res));
        System.assertEquals(new Set<String>{ 'ok', 'count', 'generatedAt', 'items' }, top.keySet());
    }
}