@IsTest
private class OfferCalculationControllerTest {

    private static OfferCalculationController.BandRow band(Decimal lower, Decimal upper, Decimal score) {
        OfferCalculationController.BandRow b = new OfferCalculationController.BandRow();
        b.lower = lower;
        b.upper = upper;
        b.upperInclusive = true;
        b.score = score;
        return b;
    }

    private static String item(String label, String type, Id calcId, Map<String, Object> inputs, List<Object> rows, Id attrId) {
        return JSON.serialize(new List<Object>{ new Map<String, Object>{
            'label' => label, 'attributeType' => type, 'impacts' => true, 'calculationId' => calcId,
            'inputs' => inputs, 'valueRows' => rows, 'attributeId' => attrId
        } });
    }

    @IsTest
    static void saveCalculation_storesBandsAndListsUsage() {
        OfferCalculationTestData d = OfferCalculationTestData.cashLoan();
        Offer_Attribute_Calculation__c calc = new Offer_Attribute_Calculation__c(
            Name = 'Amount Buckets', Calculation_Type__c = 'Formula with Bands', Formula__c = '{Value}');

        Id calcId = OfferCalculationController.saveRows(calc,
            new List<OfferCalculationController.BandRow>{ band(null, 25000, 0.1), band(25000, null, 1) });

        System.assertEquals(2, [SELECT COUNT() FROM Offer_Calculation_Band__c WHERE Calculation__c = :calcId]);
        Boolean found = false;
        for (OfferCalculationController.CalculationView v : OfferCalculationController.getCalculations()) {
            if (v.id == d.minMax.Id) {
                System.assertEquals(new List<String>{ 'Floor', 'Ceiling' }, v.placeholders);
                System.assertEquals(2, v.usedBy.size());
                found = true;
            }
        }
        System.assert(found);
        System.assertEquals(6, [SELECT COUNT() FROM Offer_Attribute_Rule__c WHERE Product_Family__c = :d.family.Id]);
        System.assert(!OfferCalculationController.getRuleCalculations().isEmpty());
    }

    @IsTest
    static void saveCalculation_rejectsBadSetups() {
        OfferCalculationTestData d = OfferCalculationTestData.cashLoan();
        List<Offer_Attribute_Calculation__c> bad = new List<Offer_Attribute_Calculation__c>{
            new Offer_Attribute_Calculation__c(Name = '', Calculation_Type__c = 'Formula', Formula__c = '{Value}'),
            new Offer_Attribute_Calculation__c(Name = 'Broken', Calculation_Type__c = 'Formula', Formula__c = '({Value}'),
            new Offer_Attribute_Calculation__c(Name = 'No bands', Calculation_Type__c = 'Formula with Bands', Formula__c = '{Value}'),
            new Offer_Attribute_Calculation__c(Id = d.minMax.Id, Name = 'Min Max', Calculation_Type__c = 'Formula', Formula__c = '{Value} / {Step}'),
            new Offer_Attribute_Calculation__c(Id = d.minMax.Id, Name = 'Min Max', Calculation_Type__c = 'Value Map')
        };
        for (Offer_Attribute_Calculation__c calc : bad) {
            try {
                OfferCalculationController.saveRows(calc, new List<OfferCalculationController.BandRow>{ band(1, 0, 2) });
                System.assert(false, 'Expected a validation error for ' + calc.Name);
            } catch (AuraHandledException e) {
                System.assert(String.isNotBlank(e.getMessage()));
            }
        }
    }

    @IsTest
    static void deleteCalculation_blockedWhileInUse() {
        OfferCalculationTestData d = OfferCalculationTestData.cashLoan();
        try {
            OfferCalculationController.deleteCalculation(d.minMax.Id);
            System.assert(false, 'Expected in-use error');
        } catch (AuraHandledException e) {
            System.assert(e.getMessage().contains('still used'));
        }
        Offer_Attribute_Calculation__c spare = new Offer_Attribute_Calculation__c(Name = 'Spare', Calculation_Type__c = 'Formula', Formula__c = '1');
        insert spare;
        OfferCalculationController.deleteCalculation(spare.Id);
        System.assertEquals(0, [SELECT COUNT() FROM Offer_Attribute_Calculation__c WHERE Id = :spare.Id]);
    }

    @IsTest
    static void checkFamilyCalculations_catchesMissingSetup() {
        OfferCalculationTestData d = OfferCalculationTestData.cashLoan();
        System.assertEquals(1, OfferCalculationController.checkFamilyCalculations(item('Amount', 'Currency', null, null, null, null)).size());
        System.assertEquals(1, OfferCalculationController.checkFamilyCalculations(item('Amount', 'Currency', d.minMax.Id,
            new Map<String, Object>{ 'Floor' => new Map<String, Object>{ 'source' => 'number', 'value' => 0 } }, null, null)).size());
        System.assertEquals(1, OfferCalculationController.checkFamilyCalculations(item('Amount', 'Currency', d.valueMap.Id, null, null, null)).size());
        System.assertEquals(1, OfferCalculationController.checkFamilyCalculations(item('Fee', 'Picklist', d.minMax.Id, null, null, null)).size());
        System.assertEquals(1, OfferCalculationController.checkFamilyCalculations(item('Note', 'Text', d.minMax.Id, null, null, null)).size());
        System.assertEquals(0, OfferCalculationController.checkFamilyCalculations(item('Fee', 'Picklist', d.valueMap.Id, null, null, null)).size());
        System.assertEquals(0, OfferCalculationController.checkFamilyCalculations(item('Amount', 'Currency', d.minMax.Id,
            new Map<String, Object>{ 'Floor' => new Map<String, Object>{ 'source' => 'number', 'value' => 0 },
                                     'Ceiling' => OfferCalculationTestData.reference(d.refByName.get('Maximum Amount')) }, null, null)).size());
    }

    @IsTest
    static void checkFamilyCalculations_validatesOptionScores() {
        String ok = '[{"label":"Fee","attributeType":"Picklist","impacts":true,"valueScores":{"YES":0,"NO":1}}]';
        String outOfRange = '[{"label":"Fee","attributeType":"Picklist","impacts":true,"valueScores":{"YES":0,"NO":1.5}}]';
        String noScore = '[{"label":"Fee","attributeType":"Picklist","impacts":true,"valueScores":{"YES":null}}]';
        String empty = '[{"label":"Fee","attributeType":"Picklist","impacts":true,"valueScores":{}}]';
        String onNumber = '[{"label":"Amount","attributeType":"Currency","impacts":true,"valueScores":{"YES":1}}]';

        System.assertEquals(0, OfferCalculationController.checkFamilyCalculations(ok).size(), 'Every option scored');
        System.assertEquals(1, OfferCalculationController.checkFamilyCalculations(outOfRange).size(), 'A score above 1 is refused');
        System.assertEquals(1, OfferCalculationController.checkFamilyCalculations(noScore).size(), 'An option without a score is refused');
        System.assertEquals(1, OfferCalculationController.checkFamilyCalculations(empty).size(), 'At least one option is needed');
        System.assertEquals(1, OfferCalculationController.checkFamilyCalculations(onNumber).size(), 'Numbers still need a formula');
    }

    private static OfferCalculationController.BandRow valueRow(String key, Decimal score) {
        OfferCalculationController.BandRow b = new OfferCalculationController.BandRow();
        b.key = key;
        b.score = score;
        return b;
    }

    @IsTest
    static void saveCalculation_valueMapRowsDriveTheScore() {
        OfferCalculationTestData d = OfferCalculationTestData.cashLoan();

        OfferCalculationController.saveRows(
            new Offer_Attribute_Calculation__c(Id = d.valueMap.Id, Name = d.valueMap.Name, Calculation_Type__c = 'Value Map'),
            new List<OfferCalculationController.BandRow>{ valueRow('YES', 0.25), valueRow('NO', 1), valueRow('MAYBE', 0.5) });

        System.assertEquals(3, [SELECT COUNT() FROM Offer_Calculation_Band__c WHERE Calculation__c = :d.valueMap.Id AND Value_Key__c != null]);
        for (List<OfferCalculationController.BandRow> bad : new List<List<OfferCalculationController.BandRow>>{
            new List<OfferCalculationController.BandRow>(),
            new List<OfferCalculationController.BandRow>{ valueRow('YES', 2) },
            new List<OfferCalculationController.BandRow>{ valueRow('YES', 0), valueRow('yes', 1) },
            new List<OfferCalculationController.BandRow>{ valueRow(' ', 0) }
        }) {
            try {
                OfferCalculationController.saveRows(
                    new Offer_Attribute_Calculation__c(Name = 'Bad map', Calculation_Type__c = 'Value Map'), bad);
                System.assert(false, 'Expected a value row error');
            } catch (AuraHandledException e) {
                System.assert(String.isNotBlank(e.getMessage()));
            }
        }
        Map<String, Object> params = OfferCalculationTestData.excelParams();
        params.put('Earlier_Repayment_Fee__c', 'YES');
        // Fee strength drops from 1 to 0.25: 0.7752911647 - 0.075
        System.assertEquals(Decimal.valueOf('0.700291'), OfferAttractivenessCalculator.calculate(OfferCalculationTestData.FAMILY_NAME, params));
    }

    @IsTest
    static void formulaThatIsAlwaysNegative_cannotBeSaved() {
        OfferCalculationController.FormulaCheck bad = OfferCalculationController.checkFormula('0 - {Value}', 'Formula');
        System.assert(!bad.ok);
        System.assert(bad.message.contains('negative'), bad.message);
        System.assert(OfferCalculationController.checkFormula('0 - {Value}', 'Formula with Bands').ok,
            'Bands read the result, so a negative result is fine there');
        System.assert(OfferCalculationController.checkFormula('({Y} - {Value}) / {X}', 'Formula').ok,
            'Positive for some values, so it can be saved');

        try {
            OfferCalculationController.saveRows(
                new Offer_Attribute_Calculation__c(Name = 'Always below zero', Calculation_Type__c = 'Formula', Formula__c = '{X} - {Y} - {Value} - 1000000'),
                null);
            System.assert(false, 'Expected the negative formula to be rejected');
        } catch (AuraHandledException e) {
            System.assert(e.getMessage().contains('negative'), e.getMessage());
        }
        Id ok = OfferCalculationController.saveRows(
            new Offer_Attribute_Calculation__c(Name = 'Gap Test', Calculation_Type__c = 'Formula', Formula__c = '({Y} - {Value}) / {X}'), null);
        System.assertNotEquals(null, ok);
    }

    @IsTest
    static void typedNumbersThatAlwaysGoNegative_blockTheFamilySave() {
        Id calcId = OfferCalculationController.saveRows(
            new Offer_Attribute_Calculation__c(Name = 'Plain Gap', Calculation_Type__c = 'Formula', Formula__c = '{Y} - {X}'), null);
        Map<String, Object> swapped = new Map<String, Object>{
            'Y' => new Map<String, Object>{ 'source' => 'number', 'value' => 10 },
            'X' => new Map<String, Object>{ 'source' => 'number', 'value' => 20 }
        };
        List<String> errors = OfferCalculationController.checkFamilyCalculations(item('Test Amount', 'Number', calcId, swapped, null, null));
        System.assertEquals(1, errors.size(), String.join(errors, ' | '));
        System.assert(errors[0].contains('negative'), errors[0]);

        Map<String, Object> right = new Map<String, Object>{
            'Y' => new Map<String, Object>{ 'source' => 'number', 'value' => 20 },
            'X' => new Map<String, Object>{ 'source' => 'number', 'value' => 10 }
        };
        System.assertEquals(0, OfferCalculationController.checkFamilyCalculations(item('Test Amount', 'Number', calcId, right, null, null)).size());

        // An input taken from another offer value is open, so nothing is certain and the save goes through.
        Map<String, Object> open = new Map<String, Object>{
            'Y' => new Map<String, Object>{ 'source' => 'number', 'value' => 10 },
            'X' => new Map<String, Object>{ 'source' => 'attribute', 'field' => 'Other__c', 'name' => 'Other' }
        };
        System.assertEquals(0, OfferCalculationController.checkFamilyCalculations(item('Test Amount', 'Number', calcId, open, null, null)).size());
    }

    @IsTest
    static void onOffFormulas_getAWarningButStayValid() {
        for (String f : new List<String>{ '{Value} - 120', '{Value} - {x}', '{Value}', '{Value} * 5' }) {
            OfferCalculationController.FormulaCheck c = OfferCalculationController.checkFormula(f, 'Formula');
            System.assert(c.ok, f + ' is still valid');
            System.assert(c.warning != null && c.warning.contains('on/off'), f + ' should warn: ' + c.warning);
        }
        for (String f : new List<String>{
            '({Value} - {Floor}) / ({Ceiling} - {Floor})', '{Value} / {Max}', '{Value} / 100', '1 - {Value} / {Max}', 'MIN(1, {Value} / 250000)'
        }) {
            OfferCalculationController.FormulaCheck c = OfferCalculationController.checkFormula(f, 'Formula');
            System.assert(c.ok, f);
            System.assertEquals(null, c.warning, f + ' is graded and should not warn');
        }
        System.assertEquals(null, OfferCalculationController.checkFormula('{Value} - 120', 'Formula with Bands').warning,
            'Bands read the result, so no warning there');
        System.assertEquals(null, OfferCalculationController.checkFormula('5', 'Formula').warning, 'No {Value}: nothing to sweep');
    }

    @IsTest
    static void formulaHelpers_reportAndPreview() {
        OfferCalculationController.FormulaCheck ok = OfferCalculationController.checkFormula('({Value} - {Floor}) / {Span}', 'Formula');
        System.assert(ok.ok);
        System.assertEquals(2, ok.placeholders.size());
        System.assert(ok.usesValue);
        System.assert(!OfferCalculationController.checkFormula('({Value}', 'Formula').ok);

        Decimal z = OfferCalculationController.previewRows('Formula with Bands', '{Rate} - {Value}',
            new List<OfferCalculationController.BandRow>{ band(null, 1, 0.1), band(1, null, 0.9) },
            new Map<String, Decimal>{ 'Rate' => 14.5, 'Value' => 8 });
        System.assertEquals(Decimal.valueOf('0.9000'), z);
        System.assertEquals(Decimal.valueOf('1.0000'), OfferCalculationController.previewRows('Formula', '{Value} * 3', null, new Map<String, Decimal>{ 'Value' => 1 }));
        try {
            OfferCalculationController.previewRows('Formula', '{Missing}', null, new Map<String, Decimal>());
            System.assert(false, 'Expected a missing value');
        } catch (AuraHandledException e) {
            System.assert(String.isNotBlank(e.getMessage()));
        }
    }

    // The browser sends band rows as one JSON string. These are the exact rows from the New calculation screen.
    @IsTest
    static void previewCalculation_readsBandsFromJson() {
        String bands = '[{"lower":1,"upper":3,"lowerInclusive":true,"upperInclusive":true,"score":0.3},'
            + '{"lower":4,"upper":7,"lowerInclusive":true,"upperInclusive":true,"score":0.5},'
            + '{"lower":8,"upper":10,"lowerInclusive":true,"upperInclusive":true,"score":0.8}]';
        String formula = '({Value} - {X}) / ({Y} - {X})';
        Map<String, Decimal> vars = new Map<String, Decimal>{ 'Value' => 10, 'X' => 2, 'Y' => 4 };
        System.assertEquals(Decimal.valueOf('0.5000'), OfferCalculationController.previewCalculation('Formula with Bands', formula, bands, vars));
        vars.put('Value', 6);
        System.assertEquals(Decimal.valueOf('0.3000'), OfferCalculationController.previewCalculation('Formula with Bands', formula, bands, vars));
        vars.put('Value', 20);
        System.assertEquals(Decimal.valueOf('0.8000'), OfferCalculationController.previewCalculation('Formula with Bands', formula, bands, vars));
        // Result 3.5 sits in the gap between the first two bands, so it scores 0.
        vars.put('Value', 9);
        System.assertEquals(Decimal.valueOf('0.0000'), OfferCalculationController.previewCalculation('Formula with Bands', formula, bands, vars));
        // Open ended bands with no From or To.
        String open = '[{"upper":25000,"upperInclusive":true,"score":0.42},{"lower":500000,"lowerInclusive":false,"upperInclusive":true,"score":1}]';
        System.assertEquals(Decimal.valueOf('0.4200'), OfferCalculationController.previewCalculation('Formula with Bands', '{Value}', open, new Map<String, Decimal>{ 'Value' => 0.5 }));
        System.assertEquals(Decimal.valueOf('1.0000'), OfferCalculationController.previewCalculation('Formula with Bands', '{Value}', open, new Map<String, Decimal>{ 'Value' => 600000 }));
        // No bands at all and plain formulas still work.
        System.assertEquals(Decimal.valueOf('0.5000'), OfferCalculationController.previewCalculation('Formula', '{Value}', null, new Map<String, Decimal>{ 'Value' => 0.5 }));
        System.assertEquals(Decimal.valueOf('0.0000'), OfferCalculationController.previewCalculation('Formula with Bands', '{Value}', '[]', new Map<String, Decimal>{ 'Value' => 5 }));
    }

    @IsTest
    static void duplicateCalculation_copiesBandsAndPicksAFreeName() {
        Offer_Attribute_Calculation__c calc = new Offer_Attribute_Calculation__c(
            Name = 'Amount Buckets', Description__c = 'Amount to strength', Calculation_Type__c = 'Formula with Bands',
            Formula__c = '{Value}', Is_Active__c = false);
        Id sourceId = OfferCalculationController.saveRows(calc,
            new List<OfferCalculationController.BandRow>{ band(null, 25000, 0.1), band(25000, null, 1) });

        Id firstId = OfferCalculationController.duplicateCalculation(sourceId);
        Id secondId = OfferCalculationController.duplicateCalculation(sourceId);

        Offer_Attribute_Calculation__c first = [SELECT Name, Description__c, Calculation_Type__c, Formula__c, Is_Active__c FROM Offer_Attribute_Calculation__c WHERE Id = :firstId];
        System.assertEquals('Amount Buckets_Copy', first.Name);
        System.assertEquals('Amount to strength', first.Description__c);
        System.assertEquals('Formula with Bands', first.Calculation_Type__c);
        System.assertEquals('{Value}', first.Formula__c);
        System.assertEquals(false, first.Is_Active__c);
        System.assertEquals('Amount Buckets_Copy2', [SELECT Name FROM Offer_Attribute_Calculation__c WHERE Id = :secondId].Name);
        System.assertEquals(2, [SELECT COUNT() FROM Offer_Calculation_Band__c WHERE Calculation__c = :firstId]);
        System.assertEquals(2, [SELECT COUNT() FROM Offer_Calculation_Band__c WHERE Calculation__c = :sourceId]);
        System.assertEquals(0, [SELECT COUNT() FROM Offer_Attribute_Rule__c WHERE Calculation__c = :firstId]);

        // A long name is cut so the suffix still fits in the 80 character Name field.
        Offer_Attribute_Calculation__c longCalc = new Offer_Attribute_Calculation__c(
            Name = 'L'.repeat(80), Calculation_Type__c = 'Formula', Formula__c = '{Value}');
        Id longId = OfferCalculationController.saveRows(longCalc, new List<OfferCalculationController.BandRow>());
        String longCopy = [SELECT Name FROM Offer_Attribute_Calculation__c WHERE Id = :OfferCalculationController.duplicateCalculation(longId)].Name;
        System.assertEquals(80, longCopy.length());
        System.assert(longCopy.endsWith('_Copy'));

        try {
            OfferCalculationController.duplicateCalculation(Id.valueOf(Offer_Attribute_Calculation__c.SObjectType.getDescribe().getKeyPrefix() + '000000000000'));
            System.assert(false, 'Expected an error for a missing calculation');
        } catch (AuraHandledException e) {
            System.assert(String.isNotBlank(e.getMessage()));
        }
    }

    @IsTest
    static void bandsWithoutAFormula_bandTheValueItself() {
        // The formula is optional for bands: a blank one is checked and stored as {Value}.
        OfferCalculationController.FormulaCheck blank = OfferCalculationController.checkFormula('', 'Formula with Bands');
        System.assert(blank.ok);
        System.assert(blank.usesValue);

        // A plain formula still needs one.
        System.assert(!OfferCalculationController.checkFormula('', 'Formula').ok);

        Id calcId = OfferCalculationController.saveRows(
            new Offer_Attribute_Calculation__c(Name = 'Plain Bands', Calculation_Type__c = 'Formula with Bands', Formula__c = '  '),
            new List<OfferCalculationController.BandRow>{ band(null, 10, 0.2), band(10, null, 0.9) });
        System.assertEquals('{Value}', [SELECT Formula__c FROM Offer_Attribute_Calculation__c WHERE Id = :calcId].Formula__c);

        OfferCalculationController.PreviewResult hit = OfferCalculationController.previewDetails(
            'Formula with Bands', '', '[{"lower":null,"upper":10,"lowerInclusive":true,"upperInclusive":false,"score":0.2},'
            + '{"lower":10,"upper":null,"lowerInclusive":true,"upperInclusive":true,"score":0.9}]',
            new Map<String, Decimal>{ 'Value' => 12 });
        System.assertEquals(Decimal.valueOf('0.9000'), hit.strength);
        System.assertEquals(1, hit.bandIndex);
    }

    @IsTest
    static void previewDetails_namesTheBandThatMatched() {
        String bands = '[{"lower":1,"upper":3,"lowerInclusive":true,"upperInclusive":true,"score":0.3},'
            + '{"lower":4,"upper":7,"lowerInclusive":true,"upperInclusive":true,"score":0.5}]';
        String formula = '({Value} - {X}) / ({Y} - {X})';
        Map<String, Decimal> vars = new Map<String, Decimal>{ 'Value' => 10, 'X' => 2, 'Y' => 4 };

        OfferCalculationController.PreviewResult hit = OfferCalculationController.previewDetails('Formula with Bands', formula, bands, vars);
        System.assertEquals(Decimal.valueOf('0.5000'), hit.strength);
        System.assertEquals(Decimal.valueOf('4.0000'), hit.result);
        System.assertEquals(1, hit.bandIndex);

        // 3.5 sits in the gap between the two bands: no band, strength 0, and the result is still reported.
        vars.put('Value', 9);
        OfferCalculationController.PreviewResult gap = OfferCalculationController.previewDetails('Formula with Bands', formula, bands, vars);
        System.assertEquals(Decimal.valueOf('0.0000'), gap.strength);
        System.assertEquals(Decimal.valueOf('3.5000'), gap.result);
        System.assertEquals(null, gap.bandIndex);

        // Past the outer bands the nearest outer band applies, and the edge says which side.
        vars.put('Value', 30);
        OfferCalculationController.PreviewResult over = OfferCalculationController.previewDetails('Formula with Bands', formula, bands, vars);
        System.assertEquals(Decimal.valueOf('0.5000'), over.strength);
        System.assertEquals(1, over.bandIndex);
        System.assertEquals('above', over.edge);
        vars.put('Value', 2);
        OfferCalculationController.PreviewResult under = OfferCalculationController.previewDetails('Formula with Bands', formula, bands, vars);
        System.assertEquals(Decimal.valueOf('0.3000'), under.strength);
        System.assertEquals(0, under.bandIndex);
        System.assertEquals('below', under.edge);
        System.assertEquals(null, hit.edge);
        // A plain formula has a result and a strength but no band.
        OfferCalculationController.PreviewResult plain = OfferCalculationController.previewDetails('Formula', '{Value} / 4', null, new Map<String, Decimal>{ 'Value' => 1 });
        System.assertEquals(Decimal.valueOf('0.2500'), plain.strength);
        System.assertEquals(null, plain.bandIndex);
    }

    @IsTest
    static void saveCalculation_storesBandsSentAsJson() {
        Offer_Attribute_Calculation__c calc = new Offer_Attribute_Calculation__c(
            Name = 'Json bands', Calculation_Type__c = 'Formula with Bands', Formula__c = '{Value}', Is_Active__c = true);
        String bands = '[{"upper":10,"upperInclusive":true,"score":0.25},{"lower":10,"lowerInclusive":false,"upperInclusive":true,"score":0.75}]';
        Id calcId = OfferCalculationController.saveCalculation(calc, bands);
        List<Offer_Calculation_Band__c> saved = [
            SELECT Lower_Bound__c, Upper_Bound__c, Lower_Inclusive__c, Upper_Inclusive__c, Score__c
            FROM Offer_Calculation_Band__c WHERE Calculation__c = :calcId ORDER BY Sort_Order__c
        ];
        System.assertEquals(2, saved.size());
        System.assertEquals(Decimal.valueOf('0.2500'), saved[0].Score__c);
        System.assertEquals(10, saved[0].Upper_Bound__c);
        System.assertEquals(Decimal.valueOf('0.7500'), saved[1].Score__c);
        System.assertEquals(10, saved[1].Lower_Bound__c);
        System.assertEquals(false, saved[1].Lower_Inclusive__c);

        Offer_Attribute_Calculation__c map1 = new Offer_Attribute_Calculation__c(
            Name = 'Json value map', Calculation_Type__c = 'Value Map', Is_Active__c = true);
        Id mapId = OfferCalculationController.saveCalculation(map1, '[{"key":"Yes","score":1},{"key":"No","score":0}]');
        System.assertEquals(2, [SELECT COUNT() FROM Offer_Calculation_Band__c WHERE Calculation__c = :mapId]);

        // Bad payloads give a readable message instead of an unhandled error.
        try {
            OfferCalculationController.previewCalculation('Formula with Bands', '{Value}', 'not json', new Map<String, Decimal>{ 'Value' => 1 });
            System.assert(false, 'Expected unreadable bands to be rejected');
        } catch (AuraHandledException e) {
            System.assert(String.isNotBlank(e.getMessage()));
        }
        // A band without its strength is still rejected on save.
        try {
            OfferCalculationController.saveCalculation(
                new Offer_Attribute_Calculation__c(Name = 'No score', Calculation_Type__c = 'Formula with Bands', Formula__c = '{Value}'),
                '[{"upper":5,"upperInclusive":true}]');
            System.assert(false, 'Expected a missing strength to be rejected');
        } catch (AuraHandledException e) {
            System.assert(e.getMessage().contains('strength'));
        }
    }
}
