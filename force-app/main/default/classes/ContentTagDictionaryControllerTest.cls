@IsTest
private class ContentTagDictionaryControllerTest {
    private static Map<String, Object> tagInput(String name, String code, String dimension, Map<String, Object> extra) {
        Map<String, Object> m = new Map<String, Object>{
            'name' => name, 'code' => code, 'dimension' => dimension, 'isActive' => true
        };
        if (extra != null) {
            m.putAll(extra);
        }
        return m;
    }

    private static String saveExpectError(Map<String, Object> input) {
        try {
            ContentTagDictionaryController.saveTag(input);
        } catch (AuraHandledException e) {
            return e.getMessage();
        }
        return null;
    }

    @IsTest
    static void testSaveToggleAndQuery() {
        Id productRtId = Schema.SObjectType.Marketing_Dictionary__c
            .getRecordTypeInfosByDeveloperName().get('Product').getRecordTypeId();
        insert new Marketing_Dictionary__c(
            Name = 'Test Saving Account',
            RecordTypeId = productRtId,
            Dictionary_Sub_Type__c = 'Product Family',
            Is_Active__c = true,
            Display_Order__c = 1
        );

        ContentTagDictionaryController.TagItem created = ContentTagDictionaryController.saveTag(
            tagInput('Friendly Tone', '#tone_friendly', 'Formality Tone', new Map<String, Object>{
                'description' => 'Warm, conversational tone.', 'tooltip' => 'Use for friendly messages.', 'displayOrder' => 1
            }));
        System.assertNotEquals(null, created.id);
        System.assertEquals('tone_friendly', created.externalKey);
        System.assertEquals(true, created.isActive);

        ContentTagDictionaryController.TagItem updated = ContentTagDictionaryController.saveTag(
            tagInput('Friendly & Warm', '#tone_friendly_v2', 'Formality Tone', new Map<String, Object>{
                'id' => created.id, 'externalKey' => 'should_be_ignored', 'displayOrder' => 2
            }));
        System.assertEquals('Friendly & Warm', updated.name);
        System.assertEquals('tone_friendly', updated.externalKey);

        ContentTagDictionaryController.TagItem deactivated = ContentTagDictionaryController.toggleTagActive(created.id, false);
        System.assertEquals(false, deactivated.isActive);

        ContentTagDictionaryController.DictionaryPayload data = ContentTagDictionaryController.getTagDictionaryData();
        System.assertEquals(1, data.subjects.size());
        System.assertEquals(1, data.tags.size());
        System.assertEquals(0, data.categories.size());
    }

    @IsTest
    static void testCategoryUniquePerDimension() {
        ContentTagDictionaryController.CategoryItem a =
            ContentTagDictionaryController.saveCategory(null, 'Value Proposition', 'EFFORTLESS', 'Speed');
        System.assertEquals('EFFORTLESS', a.name);

        // Same name, same dimension -> blocked (case-insensitive)
        try {
            ContentTagDictionaryController.saveCategory(null, 'Value Proposition', 'effortless', 'Other');
            System.assert(false, 'Expected duplicate error');
        } catch (AuraHandledException e) {
            System.assert(e.getMessage().contains('already exists'), e.getMessage());
        }

        // Same name, other dimension -> allowed
        ContentTagDictionaryController.CategoryItem b =
            ContentTagDictionaryController.saveCategory(null, 'Context', 'EFFORTLESS', 'Ctx');
        System.assertNotEquals(a.id, b.id);

        // Update own record with same name is fine; description changes
        ContentTagDictionaryController.CategoryItem a2 =
            ContentTagDictionaryController.saveCategory(a.id, 'Value Proposition', 'EFFORTLESS', 'Speed v2');
        System.assertEquals('Speed v2', a2.description);

        System.assertEquals(1, ContentTagDictionaryController.listCategories('Value Proposition').size());
        System.assertEquals(1, ContentTagDictionaryController.listCategories('Context').size());
    }

    @IsTest
    static void testCategoryValidation() {
        String[] bad = new String[]{ 'Formality Tone', 'CTA Intensity', 'Styling', 'Subject' };
        for (String dim : bad) {
            try {
                ContentTagDictionaryController.saveCategory(null, dim, 'X', null);
                System.assert(false, 'Expected error for ' + dim);
            } catch (AuraHandledException e) {
                System.assert(e.getMessage().contains('does not use categories'), e.getMessage());
            }
        }
        try {
            ContentTagDictionaryController.saveCategory(null, 'Context', ' ', null);
            System.assert(false, 'Expected name error');
        } catch (AuraHandledException e) {
            System.assert(e.getMessage().contains('name is required'), e.getMessage());
        }
        try {
            ContentTagDictionaryController.listCategories('');
            System.assert(false, 'Expected dimension error');
        } catch (AuraHandledException e) {
            System.assert(e.getMessage().contains('Dimension is required'), e.getMessage());
        }
    }

    @IsTest
    static void testTagCategoryRulesAndDescriptionFromCategory() {
        ContentTagDictionaryController.CategoryItem cat =
            ContentTagDictionaryController.saveCategory(null, 'Value Proposition', 'EFFORTLESS', 'Highlights speed.');

        // Chosen by Id; description comes from category record; legacy text synced
        ContentTagDictionaryController.TagItem t = ContentTagDictionaryController.saveTag(
            tagInput('Fast Process', '#vp_fast', 'Value Proposition', new Map<String, Object>{
                'categoryId' => cat.id, 'categoryDescription' => 'IGNORED free text'
            }));
        System.assertEquals(cat.id, t.categoryId);
        System.assertEquals('EFFORTLESS', t.category);
        System.assertEquals('Highlights speed.', t.categoryDescription);
        Marketing_Dictionary__c row = [SELECT Tag_Category__c, Tag_Category_Description__c FROM Marketing_Dictionary__c WHERE Id = :t.id];
        System.assertEquals('EFFORTLESS', row.Tag_Category__c);
        System.assertEquals(null, row.Tag_Category_Description__c, 'Tag form must not write category description');

        // Chosen by name
        ContentTagDictionaryController.TagItem t2 = ContentTagDictionaryController.saveTag(
            tagInput('Simple', '#vp_simple', 'Value Proposition', new Map<String, Object>{ 'category' => 'EFFORTLESS' }));
        System.assertEquals(cat.id, t2.categoryId);

        // Unknown category / category of another dimension -> error
        System.assert(saveExpectError(tagInput('Nope', '#vp_nope', 'Value Proposition', new Map<String, Object>{ 'category' => 'MISSING' }))
            .contains('does not exist'));
        System.assert(saveExpectError(tagInput('Ctx', '#ctx_x', 'Context', new Map<String, Object>{ 'categoryId' => cat.id }))
            .contains('does not exist'));

        // Tone / CTA / Styling: category input ignored and cleared
        for (String dim : new String[]{ 'Formality Tone', 'CTA Intensity', 'Styling' }) {
            ContentTagDictionaryController.TagItem x = ContentTagDictionaryController.saveTag(
                tagInput('T ' + dim, '#t_' + dim.deleteWhitespace(), dim, new Map<String, Object>{
                    'categoryId' => cat.id, 'category' => 'EFFORTLESS'
                }));
            System.assertEquals(null, x.categoryId);
            System.assertEquals(null, x.category);
        }

        // Tag without category is allowed; clearing works
        ContentTagDictionaryController.TagItem cleared = ContentTagDictionaryController.saveTag(
            tagInput('Fast Process', '#vp_fast', 'Value Proposition', new Map<String, Object>{ 'id' => t.id }));
        System.assertEquals(null, cleared.categoryId);
        System.assertEquals(null, cleared.category);

        // Rename category propagates to legacy text on referencing tags
        ContentTagDictionaryController.saveCategory(cat.id, 'Value Proposition', 'EASY', 'Highlights speed.');
        System.assertEquals('EASY', [SELECT Tag_Category__c FROM Marketing_Dictionary__c WHERE Id = :t2.id].Tag_Category__c);
    }

    @IsTest
    static void testDeleteCategoryBlockedWhenReferenced() {
        ContentTagDictionaryController.CategoryItem cat =
            ContentTagDictionaryController.saveCategory(null, 'Context', 'WINTER', 'Cold months');
        ContentTagDictionaryController.TagItem t = ContentTagDictionaryController.saveTag(
            tagInput('Snow', '#ctx_snow', 'Context', new Map<String, Object>{ 'categoryId' => cat.id, 'subGroup' => 'Seasonality' }));

        try {
            ContentTagDictionaryController.deleteCategory(cat.id);
            System.assert(false, 'Expected delete to be blocked');
        } catch (AuraHandledException e) {
            System.assert(e.getMessage().contains('still used'), e.getMessage());
        }
        System.assertEquals(1, ContentTagDictionaryController.getTagDictionaryData().categories[0].tagCount);

        ContentTagDictionaryController.saveTag(
            tagInput('Snow', '#ctx_snow', 'Context', new Map<String, Object>{ 'id' => t.id }));
        ContentTagDictionaryController.deleteCategory(cat.id);
        System.assertEquals(0, ContentTagDictionaryController.listCategories('Context').size());

        try {
            ContentTagDictionaryController.deleteCategory(null);
            System.assert(false);
        } catch (AuraHandledException e) {
            System.assert(e.getMessage().contains('required'));
        }
        try {
            ContentTagDictionaryController.deleteCategory(cat.id);
            System.assert(false);
        } catch (AuraHandledException e) {
            System.assert(e.getMessage().contains('not found'));
        }
    }

    @IsTest
    static void testLegacyCategoryDescriptionBulkUpdate() {
        Id tagRtId = Schema.SObjectType.Marketing_Dictionary__c
            .getRecordTypeInfosByDeveloperName().get('Content_Tag').getRecordTypeId();
        insert new Marketing_Dictionary__c(
            Name = 'Legacy', RecordTypeId = tagRtId, Tag_External_Key__c = 'legacy_1', Tag_Code__c = '#l',
            Tag_Dimension__c = 'Value Proposition', Tag_Category__c = 'OLD');
        System.assertEquals(1, ContentTagDictionaryController.updateCategoryDescription('Value Proposition', null, 'OLD', 'd'));
    }

    @IsTest
    static void testValidationErrors() {
        System.assertNotEquals(null, saveExpectError(tagInput('', '#x', 'Styling', null)));
        System.assertNotEquals(null, saveExpectError(tagInput('N', '#x', '', null)));
        System.assertNotEquals(null, saveExpectError(tagInput('N', '', 'Styling', null)));
        System.assertNotEquals(null, saveExpectError(null));
    }
}