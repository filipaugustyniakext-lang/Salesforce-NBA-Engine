@IsTest
private class CopyCockpitPlaceholdersTest {
    @IsTest
    static void placeholdersCarryTheProductFamilyTheyAreTiedTo() {
        Marketing_Dictionary__c channel = new Marketing_Dictionary__c(
            Name = 'Banner',
            RecordTypeId = Schema.SObjectType.Marketing_Dictionary__c.getRecordTypeInfosByDeveloperName().get('Channel').getRecordTypeId()
        );
        Marketing_Dictionary__c family = new Marketing_Dictionary__c(
            Name = 'Cash Loan',
            RecordTypeId = Schema.SObjectType.Marketing_Dictionary__c.getRecordTypeInfosByDeveloperName().get('Product').getRecordTypeId(),
            Dictionary_Sub_Type__c = 'Product Family'
        );
        insert new List<Marketing_Dictionary__c>{ channel, family };
        insert new List<Channel_Banner_Placement__c>{
            new Channel_Banner_Placement__c(Name = 'PH_GENERIC', Channel__c = channel.Id),
            new Channel_Banner_Placement__c(Name = 'PH_LOANS', Channel__c = channel.Id, Product_Family_Dict__c = family.Id)
        };

        Map<String, Id> familyByPlaceholder = new Map<String, Id>();
        for (Channel_Banner_Placement__c placeholder : CopyCockpitController.getPlaceholders()) {
            familyByPlaceholder.put(placeholder.Name, placeholder.Product_Family_Dict__c);
        }
        System.assertEquals(2, familyByPlaceholder.size());
        System.assertEquals(null, familyByPlaceholder.get('PH_GENERIC'), 'A generic placeholder has no product family');
        System.assertEquals(family.Id, familyByPlaceholder.get('PH_LOANS'));
    }

    @IsTest
    static void createMessageStoresTheChosenPlaceholdersInOrder() {
        Id first = fakeId(Channel_Banner_Placement__c.SObjectType, 1);
        Id second = fakeId(Channel_Banner_Placement__c.SObjectType, 2);
        Id created = CopyCockpitController.createMessage(JSON.serialize(new Map<String, Object>{
            'messageName' => 'BAN_PL_pl_Welcome_1',
            'nameStem' => 'BAN_PL_pl_Welcome',
            'version' => 1,
            'channelName' => 'Banner',
            'channelType' => 'Banner',
            'language' => 'PL',
            'placeholders' => new List<Object>{ second, first, second }
        }));
        List<String> stored = CopyCockpitController.getMessagePlaceholderIds(new List<Id>{ created });
        System.assertEquals(new List<String>{ String.valueOf(second), String.valueOf(first) }, stored,
            'Order is kept and duplicates are dropped');
    }

    @IsTest
    static void masterSettingsReplacePlaceholdersAndKeepOtherSettings() {
        Id first = fakeId(Channel_Banner_Placement__c.SObjectType, 1);
        Id second = fakeId(Channel_Banner_Placement__c.SObjectType, 2);
        CC_Message_Metadata__c variantOne = new CC_Message_Metadata__c(
            Name = 'BAN_PL_pl_Edit_1',
            Channel_Type__c = 'Banner',
            Message_Settings_JSON__c = '{"bannerType":"Hero","placeholderIds":["' + first + '"]}'
        );
        CC_Message_Metadata__c variantTwo = new CC_Message_Metadata__c(
            Name = 'BAN_PL_pl_Edit_2',
            Channel_Type__c = 'Banner'
        );
        insert new List<CC_Message_Metadata__c>{ variantOne, variantTwo };
        List<Id> variants = new List<Id>{ variantOne.Id, variantTwo.Id };

        System.assertEquals(new List<String>{ String.valueOf(first) },
            CopyCockpitController.getMessagePlaceholderIds(variants), 'The first variant that has placeholders decides');

        CopyCockpitController.saveMasterRowSettings(JSON.serialize(new Map<String, Object>{
            'variantIds' => new List<Object>{ variantOne.Id, variantTwo.Id },
            'placeholderIds' => new List<Object>{ second, first }
        }));

        Map<Id, CC_Message_Metadata__c> saved = new Map<Id, CC_Message_Metadata__c>([
            SELECT Id, Message_Settings_JSON__c FROM CC_Message_Metadata__c WHERE Id IN :variants
        ]);
        List<String> expected = new List<String>{ String.valueOf(second), String.valueOf(first) };
        for (CC_Message_Metadata__c rec : saved.values()) {
            System.assertEquals(expected, CopyCockpitController.readPlaceholderIds(rec.Message_Settings_JSON__c));
        }
        Map<String, Object> settings = (Map<String, Object>) JSON.deserializeUntyped(
            saved.get(variantOne.Id).Message_Settings_JSON__c
        );
        System.assertEquals('Hero', settings.get('bannerType'), 'Other message settings are kept');
    }

    @IsTest
    static void masterSettingsWithoutPlaceholdersLeaveTheSettingsAlone() {
        String original = '{"bannerType":"Hero"}';
        CC_Message_Metadata__c variant = new CC_Message_Metadata__c(
            Name = 'BAN_PL_pl_Same_1',
            Channel_Type__c = 'Banner',
            Message_Settings_JSON__c = original
        );
        insert variant;
        CopyCockpitController.saveMasterRowSettings(JSON.serialize(new Map<String, Object>{
            'variantIds' => new List<Object>{ variant.Id }
        }));
        System.assertEquals(original, [
            SELECT Message_Settings_JSON__c FROM CC_Message_Metadata__c WHERE Id = :variant.Id
        ].Message_Settings_JSON__c);
    }

    @IsTest
    static void settingsThatAreNotAJsonObjectAreNotOverwritten() {
        CC_Message_Metadata__c variant = new CC_Message_Metadata__c(
            Name = 'BAN_PL_pl_Bad_1',
            Channel_Type__c = 'Banner',
            Message_Settings_JSON__c = '[1,2]'
        );
        insert variant;
        try {
            CopyCockpitController.saveMasterRowSettings(JSON.serialize(new Map<String, Object>{
                'variantIds' => new List<Object>{ variant.Id },
                'placeholderIds' => new List<Object>()
            }));
            System.assert(false, 'Expected the save to be rejected');
        } catch (AuraHandledException e) {
            System.assertEquals('[1,2]', [
                SELECT Message_Settings_JSON__c FROM CC_Message_Metadata__c WHERE Id = :variant.Id
            ].Message_Settings_JSON__c);
        }
    }

    private static Id fakeId(Schema.SObjectType type, Integer n) {
        return Id.valueOf(type.getDescribe().getKeyPrefix() + String.valueOf(n).leftPad(12, '0'));
    }
}
