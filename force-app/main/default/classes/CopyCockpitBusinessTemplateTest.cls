@IsTest
private class CopyCockpitBusinessTemplateTest {
    private static CC_Message_Metadata__c insertMessage(String name, String settingsJson) {
        CC_Message_Metadata__c message = new CC_Message_Metadata__c(
            Name = name,
            MessageName__c = name.substringBeforeLast('_'),
            Channel_Type__c = 'Banner',
            Channel__c = 'Banner',
            Language__c = 'PL',
            Subject__c = 'Hero',
            Message_Settings_JSON__c = settingsJson
        );
        insert message;
        return message;
    }

    @IsTest
    static void saveAsBusinessTemplateCreatesASingleVariantTemplate() {
        CC_Message_Metadata__c source = insertMessage('BAN_PL_pl_Welcome_1', '{"bannerType":"Hero"}');
        Test.startTest();
        Id templateId = CopyCockpitController.saveAsBusinessTemplate(source.Id, '  Welcome hero  ').id;
        Test.stopTest();

        CC_Message_Metadata__c template = [
            SELECT Name, MessageName__c, Is_Business_Template__c, Version__c, Status__c, Subject__c, Channel_Type__c,
                   Language__c, Message_Settings_JSON__c, MessageVariantId__c
            FROM CC_Message_Metadata__c WHERE Id = :templateId
        ];
        System.assertEquals(true, template.Is_Business_Template__c);
        System.assertEquals('Welcome hero', template.Name);
        System.assertEquals('Welcome hero', template.MessageName__c);
        System.assertEquals(1, template.Version__c);
        System.assertEquals('Hero', template.Subject__c);
        System.assertEquals('Banner', template.Channel_Type__c);
        System.assertEquals('PL', template.Language__c);
        System.assertEquals('{"bannerType":"Hero"}', template.Message_Settings_JSON__c);
        System.assertNotEquals(null, template.MessageVariantId__c);
        System.assertEquals(1, [SELECT COUNT() FROM CC_Message_Metadata__c WHERE Name = :source.Name], 'Source is untouched');
    }

    @IsTest
    static void templatesAndMessagesAreListedSeparately() {
        CC_Message_Metadata__c source = insertMessage('BAN_PL_pl_List_1', null);
        Id templateId = CopyCockpitController.saveAsBusinessTemplate(source.Id, 'List template').id;

        List<CC_Message_Metadata__c> templates = CopyCockpitController.getBusinessTemplates('Banner');
        System.assertEquals(1, templates.size());
        System.assertEquals(templateId, templates[0].Id);

        for (CC_Message_Metadata__c row : CopyCockpitController.getMessagesForDictionaryChannel(null, 'Banner')) {
            System.assertNotEquals(templateId, row.Id, 'Templates stay out of the Messages tab');
        }
        for (CC_Message_Metadata__c row : CopyCockpitController.getMessagesForDictionaryChannel('Banner', 'Banner')) {
            System.assertNotEquals(templateId, row.Id, 'Templates stay out of the Messages tab');
        }
        System.assertEquals(0, CopyCockpitController.getBusinessTemplates('Email').size());
    }

    @IsTest
    static void saveAsBusinessTemplateValidatesTheName() {
        CC_Message_Metadata__c source = insertMessage('BAN_PL_pl_Name_1', null);
        CC_Message_Metadata__c other = insertMessage('BAN_PL_pl_Name_2', null);
        Id templateId = CopyCockpitController.saveAsBusinessTemplate(other.Id, 'Taken').id;

        for (String badName : new List<String>{ '', '   ', 'Taken', 'x'.repeat(81) }) {
            try {
                CopyCockpitController.saveAsBusinessTemplate(source.Id, badName);
                System.assert(false, 'Expected a rejection for "' + badName + '"');
            } catch (AuraHandledException e) {
                System.assertNotEquals(null, e.getMessage());
            }
        }
        try {
            CopyCockpitController.saveAsBusinessTemplate(templateId, 'Second level');
            System.assert(false, 'A Business Template cannot be saved as a Business Template');
        } catch (AuraHandledException e) {
            System.assertNotEquals(null, e.getMessage());
        }
        System.assertEquals(1, CopyCockpitController.getBusinessTemplates('Banner').size());
    }

    @IsTest
    static void businessTemplatesHaveNoLifecycleAndAreNotPushed() {
        CC_Message_Metadata__c source = insertMessage('BAN_PL_pl_Life_1', null);
        Test.startTest();
        Id templateId = CopyCockpitController.saveAsBusinessTemplate(source.Id, 'Life template').id;
        System.assertEquals(0, Limits.getFutureCalls(), 'A Business Template is never pushed to MCE');
        Test.stopTest();

        try {
            CcMessageLifecycleService.changeStatus(templateId, 'Ready');
            System.assert(false, 'A Business Template cannot change status');
        } catch (AuraHandledException e) {
            System.assert(e.getMessage().contains('Business Template'));
        }
        System.assertEquals(
            'Draft',
            [SELECT Status__c FROM CC_Message_Metadata__c WHERE Id = :templateId].Status__c
        );
        try {
            update new CC_Message_Metadata__c(Id = templateId, Status__c = 'Live');
            System.assert(false, 'The validation rule keeps a Business Template out of Live');
        } catch (DmlException e) {
            System.assert(e.getMessage().contains('Business Template'));
        }
    }

    @IsTest
    static void messageCreatedFromABusinessTemplateTakesOverThePreset() {
        CC_Message_Metadata__c source = insertMessage(
            'BAN_PL_pl_Preset_1',
            '{"bannerType":"Hero","placeholderIds":["a0X000000000001AAA"]}'
        );
        Id templateId = CopyCockpitController.saveAsBusinessTemplate(source.Id, 'Preset template').id;

        Id created = CopyCockpitController.createMessage(JSON.serialize(new Map<String, Object>{
            'messageName' => 'BAN_PL_pl_FromTemplate_1',
            'nameStem' => 'BAN_PL_pl_FromTemplate',
            'version' => 1,
            'channelName' => 'Banner',
            'channelType' => 'Banner',
            'language' => 'PL',
            'businessTemplateId' => templateId
        }));
        CC_Message_Metadata__c message = [
            SELECT Is_Business_Template__c, Status__c, Subject__c, Message_Settings_JSON__c
            FROM CC_Message_Metadata__c WHERE Id = :created
        ];
        System.assertEquals(false, message.Is_Business_Template__c, 'The result is an ordinary message');
        System.assertEquals('Draft', message.Status__c);
        System.assertEquals('Hero', message.Subject__c);
        System.assertEquals(
            '{"bannerType":"Hero","placeholderIds":["a0X000000000001AAA"]}',
            message.Message_Settings_JSON__c
        );

        String chosen = 'a0X000000000002AAA';
        Id second = CopyCockpitController.createMessage(JSON.serialize(new Map<String, Object>{
            'messageName' => 'BAN_PL_pl_FromTemplate2_1',
            'nameStem' => 'BAN_PL_pl_FromTemplate2',
            'version' => 1,
            'channelName' => 'Banner',
            'channelType' => 'Banner',
            'language' => 'PL',
            'businessTemplateId' => templateId,
            'placeholders' => new List<Object>{ chosen }
        }));
        List<String> placeholders = CopyCockpitController.getMessagePlaceholderIds(new List<Id>{ second });
        System.assertEquals(new List<String>{ chosen }, placeholders, 'The chosen placeholders win');
        Map<String, Object> settings = (Map<String, Object>) JSON.deserializeUntyped([
            SELECT Message_Settings_JSON__c FROM CC_Message_Metadata__c WHERE Id = :second
        ].Message_Settings_JSON__c);
        System.assertEquals('Hero', settings.get('bannerType'), 'Other preset settings are kept');
    }

    @IsTest
    static void businessTemplateOfAnotherChannelTypeIsRejected() {
        CC_Message_Metadata__c source = insertMessage('BAN_PL_pl_Other_1', null);
        Id templateId = CopyCockpitController.saveAsBusinessTemplate(source.Id, 'Banner only').id;
        try {
            CopyCockpitController.createMessage(JSON.serialize(new Map<String, Object>{
                'messageName' => 'EML_PL_pl_Wrong_1',
                'nameStem' => 'EML_PL_pl_Wrong',
                'version' => 1,
                'channelName' => 'Email',
                'channelType' => 'Email',
                'language' => 'PL',
                'businessTemplateId' => templateId
            }));
            System.assert(false, 'Expected a rejection');
        } catch (AuraHandledException e) {
            System.assertNotEquals(null, e.getMessage());
        }
    }

    @IsTest
    static void businessTemplatesCanBeDeleted() {
        CC_Message_Metadata__c source = insertMessage('BAN_PL_pl_Del_1', null);
        Id templateId = CopyCockpitController.saveAsBusinessTemplate(source.Id, 'Delete me').id;
        System.assertEquals(1, CopyCockpitController.deleteMessageVariants(new List<Id>{ templateId }));
        System.assertEquals(0, CopyCockpitController.getBusinessTemplates('Banner').size());
        System.assertEquals(1, [SELECT COUNT() FROM CC_Message_Metadata__c WHERE Id = :source.Id]);
    }

    private static Id createFromTemplate(Id templateId, String stem) {
        return CopyCockpitController.createMessage(JSON.serialize(new Map<String, Object>{
            'messageName' => stem + '_1',
            'nameStem' => stem,
            'version' => 1,
            'channelName' => 'Banner',
            'channelType' => 'Banner',
            'language' => 'PL',
            'businessTemplateId' => templateId
        }));
    }

    @IsTest
    static void businessTemplateUsedAsASourceCannotBeDeleted() {
        CC_Message_Metadata__c source = insertMessage('BAN_PL_pl_Used_1', null);
        Id templateId = CopyCockpitController.saveAsBusinessTemplate(source.Id, 'Used template').id;
        Id messageId = createFromTemplate(templateId, 'BAN_PL_pl_UsesTemplate');
        System.assertEquals(templateId, [SELECT Business_Template__c FROM CC_Message_Metadata__c WHERE Id = :messageId].Business_Template__c);
        System.assertEquals(1, CopyCockpitController.getBusinessTemplateUsage('Banner').get(String.valueOf(templateId)));

        try {
            CopyCockpitController.deleteMessageVariants(new List<Id>{ templateId });
            System.assert(false, 'A template used by a message cannot be deleted');
        } catch (AuraHandledException e) {
            System.assert(e.getMessage().contains('used as a source by 1 message'), e.getMessage());
        }
        System.assertEquals(1, [SELECT COUNT() FROM CC_Message_Metadata__c WHERE Id = :templateId]);

        CopyCockpitController.deleteMessageVariants(new List<Id>{ messageId });
        System.assertEquals(0, CopyCockpitController.getBusinessTemplateUsage('Banner').get(String.valueOf(templateId)));
        System.assertEquals(1, CopyCockpitController.deleteMessageVariants(new List<Id>{ templateId }));
    }

    @IsTest
    static void deletingTheTemplateTogetherWithItsMessagesIsAllowed() {
        CC_Message_Metadata__c source = insertMessage('BAN_PL_pl_Together_1', null);
        Id templateId = CopyCockpitController.saveAsBusinessTemplate(source.Id, 'Together template').id;
        Id messageId = createFromTemplate(templateId, 'BAN_PL_pl_TogetherUses');
        System.assertEquals(2, CopyCockpitController.deleteMessageVariants(new List<Id>{ templateId, messageId }));
    }

    @IsTest
    static void savingAgainFromTheSameMessageUpdatesTheExistingTemplate() {
        CC_Message_Metadata__c source = insertMessage('BAN_PL_pl_Upsert_1', '{"bannerType":"Hero"}');
        System.assertEquals(null, CopyCockpitController.getExistingBusinessTemplate(source.Id));
        CopyCockpitController.SaveBusinessTemplateResult first = CopyCockpitController.saveAsBusinessTemplate(source.Id, 'Upsert template');
        System.assertEquals(false, first.updated);
        System.assertEquals(first.id, CopyCockpitController.getExistingBusinessTemplate(source.Id).Id);
        System.assertEquals(source.Id, [SELECT Source_Message__c FROM CC_Message_Metadata__c WHERE Id = :first.id].Source_Message__c);

        update new CC_Message_Metadata__c(Id = source.Id, Subject__c = 'Changed', Message_Settings_JSON__c = '{"bannerType":"Compact"}');
        CopyCockpitController.SaveBusinessTemplateResult second = CopyCockpitController.saveAsBusinessTemplate(source.Id, 'Upsert template');
        System.assertEquals(true, second.updated);
        System.assertEquals(first.id, second.id, 'The existing template is reused');
        System.assertEquals(1, CopyCockpitController.getBusinessTemplates('Banner').size());
        CC_Message_Metadata__c template = [
            SELECT Subject__c, Message_Settings_JSON__c FROM CC_Message_Metadata__c WHERE Id = :first.id
        ];
        System.assertEquals('Changed', template.Subject__c);
        System.assertEquals('{"bannerType":"Compact"}', template.Message_Settings_JSON__c);

        CopyCockpitController.SaveBusinessTemplateResult renamed = CopyCockpitController.saveAsBusinessTemplate(source.Id, 'Renamed template');
        System.assertEquals(first.id, renamed.id);
        System.assertEquals('Renamed template', [SELECT Name FROM CC_Message_Metadata__c WHERE Id = :first.id].Name);
    }

    @IsTest
    static void upsertKeepsOtherMessagesTemplatesApart() {
        CC_Message_Metadata__c first = insertMessage('BAN_PL_pl_FirstSrc_1', null);
        CC_Message_Metadata__c second = insertMessage('BAN_PL_pl_SecondSrc_1', null);
        Id a = CopyCockpitController.saveAsBusinessTemplate(first.Id, 'Template A').id;
        Id b = CopyCockpitController.saveAsBusinessTemplate(second.Id, 'Template B').id;
        System.assertNotEquals(a, b);
        try {
            CopyCockpitController.saveAsBusinessTemplate(second.Id, 'Template A');
            System.assert(false, 'The name of another template is still taken');
        } catch (AuraHandledException e) {
            System.assertNotEquals(null, e.getMessage());
        }
    }
}
