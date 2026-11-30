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
}
