@IsTest
private class OfferAttractivenessCalculatorTest {

    @IsTest
    static void cashLoanExample_matchesExcel() {
        // Excel: 120000 / 120 instalments / 8% / omnichannel / fixed / no early-repayment fee.
        // Amount Z = (120000 - 1000) / (250000 - 1000) = 0.4779116466
        // Tenure Z = (120 - 0) / (120 - 0) = 1
        // Rate gap = 14.5 - 8 = 6.5 pp, band (6, 7] = 0.7
        // 0.4779116466*0.10 + 1*0.10 + 0.7*0.45 + 0.75*0.15 + 1*0.10 + 1*0.10 = 0.7752911647
        OfferCalculationTestData.cashLoan();

        Test.startTest();
        Decimal score = OfferAttractivenessCalculator.calculate(OfferCalculationTestData.FAMILY_NAME, OfferCalculationTestData.excelParams());
        Test.stopTest();

        System.assertEquals(Decimal.valueOf('0.775291'), score, 'Cash loan Excel example');
    }

    @IsTest
    static void valueBeyondReferenceRange_scoresAsRangeEdge() {
        OfferCalculationTestData.cashLoan();
        Map<String, Object> params = OfferCalculationTestData.excelParams();
        params.put('Maximum_Amount__c', 999999);
        params.put('Maximum_Tenure__c', 500);

        Decimal score = OfferAttractivenessCalculator.calculate(OfferCalculationTestData.FAMILY_NAME, params);

        // Amount strength clamps to 1: 0.1 + 0.1 + 0.315 + 0.1125 + 0.1 + 0.1
        System.assertEquals(Decimal.valueOf('0.827500'), score, 'Out of range values score as the edge of the range');
    }

    @IsTest
    static void blankValuesAndUnknownKeys_scoreZero() {
        OfferCalculationTestData.cashLoan();
        Map<String, Object> params = new Map<String, Object>{ 'Sales_Process__c' => 'carrier pigeon' };

        Decimal score = OfferAttractivenessCalculator.calculate(OfferCalculationTestData.FAMILY_NAME, params);

        System.assertEquals(Decimal.valueOf('0.000000'), score, 'Nothing filled in scores 0');
    }

    @IsTest
    static void attributeWithoutCalculation_scoresZero() {
        OfferCalculationTestData d = OfferCalculationTestData.cashLoan();
        update new Offer_Attribute_Rule__c(Id = d.ruleByApi.get('Nominal_Interest_Rate__c').Id, Calculation__c = null);

        Decimal score = OfferAttractivenessCalculator.calculate(OfferCalculationTestData.FAMILY_NAME, OfferCalculationTestData.excelParams());

        System.assertEquals(Decimal.valueOf('0.460291'), score, 'The rate share drops out');
    }

    @IsTest
    static void picklistScoresTypedOnTheAttribute_replaceTheTemplate() {
        OfferCalculationTestData d = OfferCalculationTestData.cashLoan();
        update new Offer_Attribute_Rule__c(
            Id = d.ruleByApi.get('Sales_Process__c').Id,
            Calculation__c = null,
            Calculation_Inputs__c = JSON.serialize(new Map<String, Object>{
                'valueScores' => new Map<String, Object>{ 'branch' => 0.2, 'Omnichannel' => 1, 'online' => 0.9 }
            })
        );

        Decimal score = OfferAttractivenessCalculator.calculate(OfferCalculationTestData.FAMILY_NAME, OfferCalculationTestData.excelParams());

        // omnichannel now scores 1 instead of 0.75 on a 15% weight: 0.775291 + 0.25 * 0.15
        System.assertEquals(Decimal.valueOf('0.812791'), score, 'Typed option scores drive the strength, whatever the case');
        System.assertEquals(0, OfferAttractivenessCalculator.scoreIssues(OfferCalculationTestData.FAMILY_NAME, OfferCalculationTestData.excelParams()).size(),
            'Typed option scores are a complete setup');

        Map<String, Object> params = OfferCalculationTestData.excelParams();
        params.put('Sales_Process__c', 'carrier pigeon');
        System.assertEquals(Decimal.valueOf('0.662791'), OfferAttractivenessCalculator.calculate(OfferCalculationTestData.FAMILY_NAME, params),
            'An option that has no score contributes 0');
    }

    @IsTest
    static void attributeInput_usesAnotherOfferValue() {
        OfferCalculationTestData d = OfferCalculationTestData.cashLoan();
        Offer_Attribute_Rule__c tenure = new Offer_Attribute_Rule__c(Id = d.ruleByApi.get('Maximum_Tenure__c').Id);
        tenure.Calculation_Inputs__c = JSON.serialize(new Map<String, Object>{
            'Floor' => new Map<String, Object>{ 'source' => 'number', 'value' => 0 },
            'Ceiling' => new Map<String, Object>{ 'source' => 'attribute', 'field' => 'Cap__c', 'name' => 'Cap' }
        });
        update tenure;
        Map<String, Object> params = OfferCalculationTestData.excelParams();
        params.put('Cap__c', 240);

        Decimal score = OfferAttractivenessCalculator.calculate(OfferCalculationTestData.FAMILY_NAME, params);

        // Tenure strength 120 / 240 = 0.5 instead of 1
        System.assertEquals(Decimal.valueOf('0.725291'), score, 'Ceiling comes from the other offer value');
    }

    @IsTest
    static void scoreIssues_flagHiddenZeros() {
        OfferCalculationTestData d = OfferCalculationTestData.cashLoan();
        System.assertEquals(0, OfferAttractivenessCalculator.scoreIssues(OfferCalculationTestData.FAMILY_NAME, OfferCalculationTestData.excelParams()).size(),
            'The Excel example has nothing to report');
        System.assertEquals(0, OfferAttractivenessCalculator.scoreIssues(OfferCalculationTestData.FAMILY_NAME, new Map<String, Object>()).size(),
            'Blank values are the required check\'s job');
        System.assertEquals(0, OfferAttractivenessCalculator.scoreIssues(null, null).size());

        // 500 is under the 1000 floor: (500 - 1000) / 249000 is negative and would score a silent 0.
        Map<String, Object> low = OfferCalculationTestData.excelParams();
        low.put('Maximum_Amount__c', 500);
        List<String> issues = OfferAttractivenessCalculator.scoreIssues(OfferCalculationTestData.FAMILY_NAME, low);
        System.assertEquals(1, issues.size());
        System.assert(issues[0].contains('below 0'), issues[0]);

        update new Offer_Attribute_Rule__c(Id = d.ruleByApi.get('Nominal_Interest_Rate__c').Id, Calculation__c = null);
        issues = OfferAttractivenessCalculator.scoreIssues(OfferCalculationTestData.FAMILY_NAME, OfferCalculationTestData.excelParams());
        System.assertEquals(1, issues.size());
        System.assert(issues[0].contains('no calculation'), issues[0]);
    }

    @IsTest
    static void scoreIssues_flagUncoveredBandAndMissingInput() {
        OfferCalculationTestData d = OfferCalculationTestData.cashLoan();
        // Remove the open-ended top band: a very low rate (a result far above the bands) now takes the top band, so it is not an issue.
        delete [SELECT Id FROM Offer_Calculation_Band__c WHERE Calculation__c = :d.loanGap.Id AND Upper_Bound__c = null];
        Map<String, Object> params = OfferCalculationTestData.excelParams();
        params.put('Nominal_Interest_Rate__c', -20);
        System.assertEquals(0, OfferAttractivenessCalculator.scoreIssues(OfferCalculationTestData.FAMILY_NAME, params).size());

        // Remove a band in the middle: a rate that lands in the gap scores 0 and is flagged.
        delete [SELECT Id FROM Offer_Calculation_Band__c WHERE Calculation__c = :d.loanGap.Id AND Lower_Bound__c = 4];
        params.put('Nominal_Interest_Rate__c', 10);
        List<String> issues = OfferAttractivenessCalculator.scoreIssues(OfferCalculationTestData.FAMILY_NAME, params);
        System.assertEquals(1, issues.size());
        System.assert(issues[0].contains('gap between bands'), issues[0]);

        update new Offer_Attribute_Rule__c(Id = d.ruleByApi.get('Maximum_Tenure__c').Id,
            Calculation_Inputs__c = JSON.serialize(new Map<String, Object>{
                'Floor' => new Map<String, Object>{ 'source' => 'number', 'value' => 0 },
                'Ceiling' => new Map<String, Object>{ 'source' => 'number', 'value' => 0 }
            }));
        issues = OfferAttractivenessCalculator.scoreIssues(OfferCalculationTestData.FAMILY_NAME, OfferCalculationTestData.excelParams());
        System.assert(issues[0].contains('cannot be worked out'), String.join(issues, ' | '));
    }

    private static Offer_Calculation_Band__c bandRec(Decimal lower, Decimal upper, Boolean upperInclusive, Decimal score) {
        return new Offer_Calculation_Band__c(Lower_Bound__c = lower, Upper_Bound__c = upper, Lower_Inclusive__c = true,
            Upper_Inclusive__c = upperInclusive, Score__c = score);
    }

    @IsTest
    static void matchBand_resultsPastTheOuterBandsTakeTheOuterBand() {
        // 0-2, 2-4, 4-6, 6-8, 8-10 with strengths 0.1 to 0.5, From included and To left out.
        List<Offer_Calculation_Band__c> bands = new List<Offer_Calculation_Band__c>();
        for (Integer i = 0; i < 5; i++) bands.add(bandRec(i * 2, i * 2 + 2, false, (i + 1) / 10.0));

        System.assertEquals(0.3, OfferAttractivenessCalculator.matchBand(5, bands), 'Inside a band');
        System.assertEquals(0.1, OfferAttractivenessCalculator.matchBand(0, bands), 'On the first From');
        System.assertEquals(0.5, OfferAttractivenessCalculator.matchBand(10, bands), 'On the last To, which is left out, still the top band');
        System.assertEquals(0.5, OfferAttractivenessCalculator.matchBand(11, bands), 'Over the top');
        System.assertEquals(0.5, OfferAttractivenessCalculator.matchBand(1000000, bands), 'Far over the top');
        System.assertEquals(0.1, OfferAttractivenessCalculator.matchBand(-3, bands), 'Under the bottom');
        System.assertEquals(4, OfferAttractivenessCalculator.bandPosition(11, bands));
        System.assertEquals(0, OfferAttractivenessCalculator.bandPosition(-3, bands));
        System.assert(OfferAttractivenessCalculator.bandCovers(11, bands));

        // The top and bottom are decided by the numbers, not by the order the rows are listed in.
        List<Offer_Calculation_Band__c> shuffled = new List<Offer_Calculation_Band__c>{ bands[2], bands[4], bands[0], bands[3], bands[1] };
        System.assertEquals(0.5, OfferAttractivenessCalculator.matchBand(99, shuffled));
        System.assertEquals(0.1, OfferAttractivenessCalculator.matchBand(-99, shuffled));

        // A gap between bands still matches nothing.
        List<Offer_Calculation_Band__c> gap = new List<Offer_Calculation_Band__c>{ bandRec(0, 2, false, 0.2), bandRec(4, 6, false, 0.6) };
        System.assertEquals(0, OfferAttractivenessCalculator.matchBand(3, gap));
        System.assert(!OfferAttractivenessCalculator.bandCovers(3, gap));
        System.assertEquals(0.6, OfferAttractivenessCalculator.matchBand(9, gap));
        System.assertEquals(0.2, OfferAttractivenessCalculator.matchBand(-1, gap));

        // An open ended side already covers everything on that side, and a gap next to it is still a gap.
        List<Offer_Calculation_Band__c> openTop = new List<Offer_Calculation_Band__c>{ bandRec(0, 2, false, 0.2), bandRec(4, null, true, 0.9) };
        System.assertEquals(0.9, OfferAttractivenessCalculator.matchBand(1000, openTop));
        System.assertEquals(0, OfferAttractivenessCalculator.matchBand(3, openTop));
        System.assertEquals(0.2, OfferAttractivenessCalculator.matchBand(-1, openTop));

        // A single band, and nothing at all.
        List<Offer_Calculation_Band__c> one = new List<Offer_Calculation_Band__c>{ bandRec(0, 10, true, 0.7) };
        System.assertEquals(0.7, OfferAttractivenessCalculator.matchBand(50, one));
        System.assertEquals(0.7, OfferAttractivenessCalculator.matchBand(-50, one));
        System.assertEquals(0, OfferAttractivenessCalculator.matchBand(5, new List<Offer_Calculation_Band__c>()));
        System.assertEquals(0, OfferAttractivenessCalculator.matchBand(null, bands));
    }

    @IsTest
    static void familyWithoutScoredAttributes_returnsNull() {
        System.assertEquals(null, OfferAttractivenessCalculator.calculate('No Such Family', new Map<String, Object>()));
        System.assertEquals(null, OfferAttractivenessCalculator.scoreOffer(null, null));
    }

    @IsTest
    static void boundsForFamily_readsReferenceRange() {
        OfferCalculationTestData.cashLoan();

        Map<String, OfferAttractivenessCalculator.InputBound> bounds = OfferAttractivenessCalculator.boundsForFamily(OfferCalculationTestData.FAMILY_NAME);

        System.assertEquals(1000, bounds.get('Maximum_Amount__c').minimum);
        System.assertEquals(250000, bounds.get('Maximum_Amount__c').maximum);
        System.assertEquals(120, bounds.get('Maximum_Tenure__c').maximum);
    }
}
