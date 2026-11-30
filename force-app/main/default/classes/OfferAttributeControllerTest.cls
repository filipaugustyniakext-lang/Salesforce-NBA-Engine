@IsTest
private class OfferAttributeControllerTest {

    @IsTest
    static void weightedAttributesComeBackRequiredWithTheirWeight() {
        OfferCalculationTestData d = OfferCalculationTestData.cashLoan();

        // One extra attribute that does not count toward the score and is not required.
        Id offerRt = Schema.SObjectType.Marketing_Dictionary__c.getRecordTypeInfosByDeveloperName().get('Offer').getRecordTypeId();
        Marketing_Dictionary__c extra = new Marketing_Dictionary__c(Name = 'Extra Note', RecordTypeId = offerRt,
            Parameter_API_Name__c = 'Extra_Note__c', Parameter_Type__c = 'Text');
        insert extra;
        insert new Offer_Attribute_Rule__c(Product_Family__c = d.family.Id, Offer_Attribute__c = extra.Id,
            Impacts_Attractiveness__c = false, Is_Required__c = false, Is_Visible__c = true);

        Test.startTest();
        List<OfferAttributeController.AttributeView> views =
            OfferAttributeController.getOfferAttributesForFamily(OfferCalculationTestData.FAMILY_NAME);
        Test.stopTest();

        Map<String, OfferAttributeController.AttributeView> byApi = new Map<String, OfferAttributeController.AttributeView>();
        for (OfferAttributeController.AttributeView v : views) {
            byApi.put(v.fieldApiName, v);
        }

        OfferAttributeController.AttributeView rate = byApi.get('Nominal_Interest_Rate__c');
        System.assertNotEquals(null, rate, 'weighted attribute is returned');
        System.assertEquals(true, rate.impactsAttractiveness);
        System.assertEquals(0.45, rate.attractivenessWeight);
        System.assertEquals(true, rate.isRequired, 'a weighted attribute is always required');

        OfferAttributeController.AttributeView note = byApi.get('Extra_Note__c');
        System.assertNotEquals(null, note, 'unweighted attribute is returned');
        System.assertEquals(false, note.impactsAttractiveness);
        System.assertEquals(null, note.attractivenessWeight);
        System.assertEquals(false, note.isRequired, 'an unweighted attribute stays optional unless set to required');
    }

    @IsTest
    static void referenceValuesPicklistsAndHiddenRules() {
        Id productRt = Schema.SObjectType.Marketing_Dictionary__c.getRecordTypeInfosByDeveloperName().get('Product').getRecordTypeId();
        Id offerRt = Schema.SObjectType.Marketing_Dictionary__c.getRecordTypeInfosByDeveloperName().get('Offer').getRecordTypeId();
        Marketing_Dictionary__c family = new Marketing_Dictionary__c(Name = 'Attr Feed Family', RecordTypeId = productRt,
            Dictionary_Sub_Type__c = 'Product Family');
        insert family;

        List<Offer_Reference_Value__c> refs = new List<Offer_Reference_Value__c>{
            new Offer_Reference_Value__c(Name = 'Pct', Value_Type__c = 'Percent', Reference_Value__c = 5, Product_Family__c = family.Id, Is_Active__c = true),
            new Offer_Reference_Value__c(Name = 'Dys', Value_Type__c = 'Days', Reference_Value__c = 30, Product_Family__c = family.Id, Is_Active__c = true),
            new Offer_Reference_Value__c(Name = 'Mon', Value_Type__c = 'Months', Reference_Value__c = 12, Product_Family__c = family.Id, Is_Active__c = true),
            new Offer_Reference_Value__c(Name = 'Cur', Value_Type__c = 'Currency', Reference_Value__c = 1500, Product_Family__c = family.Id, Is_Active__c = true),
            new Offer_Reference_Value__c(Name = 'Rng Min', Value_Type__c = 'Range', Reference_Value__c = 10, Product_Family__c = family.Id,
                Is_Active__c = true, Range_Key__c = 'feed-range', Range_Bound__c = 'Min'),
            new Offer_Reference_Value__c(Name = 'Rng Max', Value_Type__c = 'Range', Reference_Value__c = 20, Product_Family__c = family.Id,
                Is_Active__c = true, Range_Key__c = 'feed-range', Range_Bound__c = 'Max')
        };
        insert refs;

        List<Marketing_Dictionary__c> attrs = new List<Marketing_Dictionary__c>();
        for (Integer i = 0; i < 6; i++) {
            attrs.add(new Marketing_Dictionary__c(Name = 'Feed ' + i, RecordTypeId = offerRt,
                Parameter_API_Name__c = 'Feed_' + i + '__c', Parameter_Type__c = 'Number'));
        }
        attrs.add(new Marketing_Dictionary__c(Name = 'Feed Pick', RecordTypeId = offerRt, Parameter_API_Name__c = 'Feed_Pick__c',
            Parameter_Type__c = 'Picklist', Picklist_Values__c = 'Alpha\nBeta\n'));
        attrs.add(new Marketing_Dictionary__c(Name = 'Feed Hidden', RecordTypeId = offerRt, Parameter_API_Name__c = 'Feed_Hidden__c',
            Parameter_Type__c = 'Number'));
        insert attrs;

        List<Offer_Attribute_Rule__c> rules = new List<Offer_Attribute_Rule__c>();
        for (Integer i = 0; i < 6; i++) {
            rules.add(new Offer_Attribute_Rule__c(Product_Family__c = family.Id, Offer_Attribute__c = attrs[i].Id,
                Reference_Value__c = refs[i].Id, Is_Visible__c = true, Display_Order__c = i));
        }
        rules.add(new Offer_Attribute_Rule__c(Product_Family__c = family.Id, Offer_Attribute__c = attrs[6].Id, Is_Visible__c = true,
            Display_Order__c = 10));
        rules.add(new Offer_Attribute_Rule__c(Product_Family__c = family.Id, Offer_Attribute__c = attrs[7].Id, Is_Visible__c = false));
        insert rules;

        List<OfferAttributeController.AttributeView> views = OfferAttributeController.getOfferAttributesForFamily('Attr Feed Family');
        System.assertEquals(7, views.size(), 'hidden rules are left out');
        System.assertEquals('5%', views[0].referenceValue);
        System.assertEquals('30 days', views[1].referenceValue);
        System.assertEquals('12 months', views[2].referenceValue);
        System.assert(views[3].referenceValue.startsWith('1500'), 'currency is shown as a plain number');
        System.assertEquals(10, views[4].referenceValueMin);
        System.assertEquals(20, views[4].referenceValueMax);
        System.assertEquals(new List<String>{ 'Alpha', 'Beta' }, views[6].picklistOptions);
        for (OfferAttributeController.AttributeView v : views) {
            System.assertEquals(false, v.isRequired);
            System.assertEquals(false, v.impactsAttractiveness);
        }
    }

    private static Boolean ruleExists(Id ruleId) {
        return ![SELECT Id FROM Offer_Attribute_Rule__c WHERE Id = :ruleId].isEmpty();
    }

    @IsTest
    static void removeFromFamily_deletesOnlyThatFamilysRule() {
        Id productRt = Schema.SObjectType.Marketing_Dictionary__c.getRecordTypeInfosByDeveloperName().get('Product').getRecordTypeId();
        Id offerRt = Schema.SObjectType.Marketing_Dictionary__c.getRecordTypeInfosByDeveloperName().get('Offer').getRecordTypeId();
        Marketing_Dictionary__c famA = new Marketing_Dictionary__c(Name = 'Fam A', RecordTypeId = productRt, Dictionary_Sub_Type__c = 'Product Family');
        Marketing_Dictionary__c famB = new Marketing_Dictionary__c(Name = 'Fam B', RecordTypeId = productRt, Dictionary_Sub_Type__c = 'Product Family');
        insert new List<Marketing_Dictionary__c>{ famA, famB };
        Marketing_Dictionary__c attr = new Marketing_Dictionary__c(Name = 'Shared', RecordTypeId = offerRt,
            Parameter_API_Name__c = 'Shared__c', Parameter_Type__c = 'Text');
        insert attr;
        Offer_Attribute_Rule__c ruleA = new Offer_Attribute_Rule__c(Product_Family__c = famA.Id, Offer_Attribute__c = attr.Id, Is_Visible__c = true);
        Offer_Attribute_Rule__c ruleB = new Offer_Attribute_Rule__c(Product_Family__c = famB.Id, Offer_Attribute__c = attr.Id, Is_Visible__c = true);
        insert new List<Offer_Attribute_Rule__c>{ ruleA, ruleB };

        OfferAttributeController.removeFromFamily(ruleA.Id);

        System.assertEquals(false, ruleExists(ruleA.Id), 'removed from Fam A');
        System.assertEquals(true, ruleExists(ruleB.Id), 'still in Fam B');
        System.assertEquals(1, [SELECT COUNT() FROM Marketing_Dictionary__c WHERE Id = :attr.Id], 'the attribute itself stays');
        OfferAttributeController.removeFromFamily(ruleA.Id); // already gone: no error
    }

    @IsTest
    static void removeFromFamily_weightedAttributeIsProtectedWhileOffersAreLive() {
        OfferCalculationTestData d = OfferCalculationTestData.cashLoan();
        Offer__c offer = new Offer__c(Name = 'Live Offer', Country_Code__c = 'PL', Offer_Status__c = 'Active', Is_Active__c = true);
        insert offer;
        Offer_Version__c live = new Offer_Version__c(Offer_Lookup__c = offer.Id, Name = 'Live Offer_v1', Version_Number__c = 1,
            Version_Status__c = 'Active', Product_Family_Name__c = OfferCalculationTestData.FAMILY_NAME);
        insert live;

        try {
            OfferAttributeController.removeFromFamily(d.ruleByApi.get('Maximum_Amount__c').Id);
            System.assert(false, 'a weighted attribute of a live offer cannot be removed');
        } catch (AuraHandledException e) {
            System.assert(e.getMessage().contains('Live Offer'), e.getMessage());
            System.assert(e.getMessage().contains('Deactivate'), e.getMessage());
        }

        live.Version_Status__c = 'Deactivated';
        update live;
        OfferAttributeController.removeFromFamily(d.ruleByApi.get('Maximum_Amount__c').Id);
        System.assertEquals(false, ruleExists(d.ruleByApi.get('Maximum_Amount__c').Id), 'allowed once the offer is deactivated');
    }

    @IsTest
    static void removeFromFamily_blockedWhileAnotherCalculationUsesItAsInput() {
        OfferCalculationTestData d = OfferCalculationTestData.cashLoan();
        Offer_Attribute_Rule__c tenure = d.ruleByApi.get('Maximum_Tenure__c');
        tenure.Calculation_Inputs__c = JSON.serialize(new Map<String, Object>{
            'Floor' => new Map<String, Object>{ 'source' => 'attribute', 'field' => 'Maximum_Amount__c', 'name' => 'Maximum Amount' },
            'Ceiling' => new Map<String, Object>{ 'source' => 'number', 'value' => 120 }
        });
        update tenure;

        try {
            OfferAttributeController.removeFromFamily(d.ruleByApi.get('Maximum_Amount__c').Id);
            System.assert(false, 'an attribute used as an input cannot be removed');
        } catch (AuraHandledException e) {
            System.assert(e.getMessage().contains('Maximum Tenure'), e.getMessage());
        }
    }

    @IsTest
    static void blankFamilyReturnsNothing() {
        System.assertEquals(0, OfferAttributeController.getOfferAttributesForFamily('').size());
    }
}
