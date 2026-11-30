@IsTest
private class ScoringSettingSaveTest {
    @TestSetup
    static void setupDictionary() {
        Id productRt = Schema.SObjectType.Marketing_Dictionary__c
            .getRecordTypeInfosByDeveloperName().get('Product').getRecordTypeId();
        Id campaignRt = Schema.SObjectType.Marketing_Dictionary__c
            .getRecordTypeInfosByDeveloperName().get('Campaign').getRecordTypeId();
        insert new List<Marketing_Dictionary__c>{
            new Marketing_Dictionary__c(
                Name = 'PF Test', RecordTypeId = productRt, Dictionary_Sub_Type__c = 'Product Family', Is_Active__c = true
            ),
            new Marketing_Dictionary__c(
                Name = 'Topic Test', RecordTypeId = campaignRt, Dictionary_Sub_Type__c = 'Topic', Is_Active__c = true
            )
        };
        insert new Marketing_Dictionary__c(
            Name = 'Model A',
            RecordTypeId = campaignRt,
            Dictionary_Sub_Type__c = 'Scoring Model',
            Is_Active__c = true,
            Model_Id__c = '7',
            Offering_Type__c = 'Product Family',
            Assigned_Topic_Dict__c = [SELECT Id FROM Marketing_Dictionary__c WHERE Dictionary_Sub_Type__c = 'Topic' LIMIT 1].Id,
            Product_Family__c = String.valueOf([SELECT Id FROM Marketing_Dictionary__c WHERE Dictionary_Sub_Type__c = 'Product Family' LIMIT 1].Id)
        );
    }

    private static List<Map<String, String>> columns() {
        List<Map<String, String>> rows = new List<Map<String, String>>();
        for (String name : new List<String>{ 'Model_Id__c', 'Score__c', 'Calibrated__c' }) {
            rows.add(new Map<String, String>{ 'value' => name, 'label' => name, 'dataType' => 'DECIMAL' });
        }
        return rows;
    }

    private static Scoring_Model_Setting__c record(String objectApi, String objectType) {
        return new Scoring_Model_Setting__c(
            Scoring_Model__c = [SELECT Id FROM Marketing_Dictionary__c WHERE Dictionary_Sub_Type__c = 'Scoring Model' LIMIT 1].Id,
            Data360_DMO__c = objectApi,
            Data360_Object_Type__c = objectType,
            Source_Model_Id_Column__c = 'Model_Id__c',
            Model_Source__c = 'GCP',
            Base_Score_Column__c = 'Score__c',
            Base_Score_Formula_Mode__c = 'AsIs',
            Calibrated_Base_Score_Column__c = 'Calibrated__c',
            Calibrated_Score_Formula_Mode__c = 'AsIs',
            Model_From_Date__c = Date.today(),
            Model_To_Date__c = Date.today().addDays(30)
        );
    }

    private static String saveError(Scoring_Model_Setting__c record) {
        try {
            MarketingDictionaryManagerController.saveScoringModelSetting(record, false);
        } catch (Exception e) {
            return e.getMessage();
        }
        return null;
    }

    private static Scoring_Model_Setting__c reload(Id id) {
        return [
            SELECT Status__c, Data360_DMO__c, Data360_Object_Type__c, Model_Source__c, Model_Source_Other__c,
                   Base_Score_Formula_Mode__c, Base_Score_Formula__c, Base_Score_Factor__c,
                   Calibrated_Score_Formula_Mode__c, Calibrated_Score_Formula__c
            FROM Scoring_Model_Setting__c
            WHERE Id = :id
        ];
    }

    @IsTest
    static void asIsFormulaStoresTheQuotedColumn() {
        MarketingDictionaryManagerController.testFieldRows = columns();
        Id id = MarketingDictionaryManagerController.saveScoringModelSetting(record('Scores__dlm', 'DMO'), false);

        Scoring_Model_Setting__c saved = reload(id);
        System.assertEquals('Draft', saved.Status__c);
        System.assertEquals('DMO', saved.Data360_Object_Type__c);
        System.assertEquals('AsIs', saved.Base_Score_Formula_Mode__c);
        System.assertEquals('"Score__c"', saved.Base_Score_Formula__c);
        System.assertEquals('"Calibrated__c"', saved.Calibrated_Score_Formula__c);
        System.assertEquals(null, saved.Base_Score_Factor__c);
    }

    @IsTest
    static void objectTypeIsInferredFromTheApiNameWhenMissing() {
        MarketingDictionaryManagerController.testFieldRows = columns();
        Id id = MarketingDictionaryManagerController.saveScoringModelSetting(record('Scores__dll', null), false);
        System.assertEquals('DLO', reload(id).Data360_Object_Type__c);
        System.assertEquals('DLO', MarketingDictionaryManagerController.resolveSourceObjectType('dlo', 'x__dlm'));
        System.assertEquals('DMO', MarketingDictionaryManagerController.resolveSourceObjectType(null, 'x__dlm'));
        try {
            MarketingDictionaryManagerController.resolveSourceObjectType('Segment', 'x__dlm');
            System.assert(false, 'An unknown object type must be rejected');
        } catch (AuraHandledException e) {
            System.assert(e.getMessage().contains('DMO or DLO'));
        }
    }

    @IsTest
    static void otherModelSourceNeedsADescription() {
        MarketingDictionaryManagerController.testFieldRows = columns();
        Scoring_Model_Setting__c row = record('Scores__dlm', 'DMO');
        row.Model_Source__c = 'Other';
        System.assert(saveError(row).contains('Describe the model source'));

        row.Model_Source_Other__c = '   ';
        System.assert(saveError(row).contains('Describe the model source'));

        row.Model_Source_Other__c = '  Vendor engine ';
        Id id = MarketingDictionaryManagerController.saveScoringModelSetting(row, false);
        System.assertEquals('Vendor engine', reload(id).Model_Source_Other__c);
    }

    @IsTest
    static void otherDescriptionIsDroppedWhenTheSourceIsNotOther() {
        MarketingDictionaryManagerController.testFieldRows = columns();
        Scoring_Model_Setting__c row = record('Scores__dlm', 'DMO');
        row.Model_Source__c = 'GCP';
        row.Model_Source_Other__c = 'Leftover';
        Id id = MarketingDictionaryManagerController.saveScoringModelSetting(row, false);
        System.assertEquals(null, reload(id).Model_Source_Other__c);
    }

    @IsTest
    static void customFormulaIsSavedAfterDataCloudAcceptsIt() {
        MarketingDictionaryManagerController.testFieldRows = columns();
        MarketingDictionaryManagerController.testProbeResult = new Map<String, String>{ 'sample' => '12', 'type' => 'DOUBLE' };
        Scoring_Model_Setting__c row = record('Scores__dlm', 'DMO');
        row.Base_Score_Formula_Mode__c = 'Custom';
        row.Base_Score_Formula__c = '  "Score__c" * 100 ';
        row.Calibrated_Score_Formula_Mode__c = 'Custom';
        row.Calibrated_Score_Formula__c = 'ROUND("Calibrated__c" / 10, 4)';
        Id id = MarketingDictionaryManagerController.saveScoringModelSetting(row, false);

        Scoring_Model_Setting__c saved = reload(id);
        System.assertEquals('Custom', saved.Base_Score_Formula_Mode__c);
        System.assertEquals('"Score__c" * 100', saved.Base_Score_Formula__c);
        System.assertEquals('ROUND("Calibrated__c" / 10, 4)', saved.Calibrated_Score_Formula__c);
    }

    @IsTest
    static void customFormulaThatDataCloudRejectsIsNotSaved() {
        MarketingDictionaryManagerController.testFieldRows = columns();
        MarketingDictionaryManagerController.testProbeResult = new Map<String, String>{ 'error' => 'Unknown function FOO' };
        Scoring_Model_Setting__c row = record('Scores__dlm', 'DMO');
        row.Base_Score_Formula_Mode__c = 'Custom';
        row.Base_Score_Formula__c = 'FOO("Score__c")';

        String message = saveError(row);
        System.assert(message.contains('could not run in Data360'), message);
        System.assert(message.contains('Unknown function FOO'), message);
        System.assertEquals(0, [SELECT COUNT() FROM Scoring_Model_Setting__c]);
    }

    @IsTest
    static void legacyMultiplyModeIsRejected() {
        MarketingDictionaryManagerController.testFieldRows = columns();
        Scoring_Model_Setting__c row = record('Scores__dlm', 'DMO');
        row.Base_Score_Formula_Mode__c = 'Multiply';
        System.assert(saveError(row).contains('custom formula'));
    }

    @IsTest
    static void formulaStaticChecksRejectNonExpressions() {
        Map<String, String> cols = new Map<String, String>{ 'score__c' => 'Score__c' };
        String[] bad = new List<String>{
            '',
            '"Missing__c" * 2',
            '"Score__c" * 2; DROP TABLE x',
            '"Score__c" -- comment',
            '/* c */ "Score__c"',
            '(SELECT 1)',
            '"Score__c" FROM Scores__dlm',
            '("Score__c" * 2',
            '"Score__c" * 2)',
            '"Score__c * 2',
            '"Score__c" * \'abc',
            '"Score__c" + ' + '1'.repeat(260)
        };
        for (String formula : bad) {
            try {
                MarketingDictionaryManagerController.checkScoreFormula(formula, 'Base Score', cols);
                System.assert(false, 'Expected a rejection for: ' + formula);
            } catch (AuraHandledException e) {
                System.assert(e.getMessage().startsWith('Base Score formula'), e.getMessage());
            }
        }
    }

    @IsTest
    static void formulaStaticChecksAcceptSqlExpressionsAndKeywordsInsideNamesAndText() {
        Map<String, String> cols = new Map<String, String>{ 'score__c' => 'Score__c', 'from_date__c' => 'From_Date__c' };
        System.assertEquals('"score__c" * 100', MarketingDictionaryManagerController.checkScoreFormula('"score__c" * 100', 'Base Score', cols));
        System.assertEquals(
            'CASE WHEN "From_Date__c" IS NULL THEN 0 ELSE "Score__c" END',
            MarketingDictionaryManagerController.checkScoreFormula(
                'CASE WHEN "From_Date__c" IS NULL THEN 0 ELSE "Score__c" END', 'Base Score', cols
            )
        );
        System.assertEquals(
            '"Score__c" + LENGTH(\'select from\')',
            MarketingDictionaryManagerController.checkScoreFormula('"Score__c" + LENGTH(\'select from\')', 'Base Score', cols)
        );
    }

    @IsTest
    static void testScoreFormulaReturnsTheSampleValue() {
        MarketingDictionaryManagerController.testFieldRows = columns();
        MarketingDictionaryManagerController.testProbeResult = new Map<String, String>{ 'sample' => '42', 'type' => 'DOUBLE' };
        Map<String, String> result = MarketingDictionaryManagerController.testScoreFormula('Scores__dlm', 'DMO', '"Score__c" * 100');
        System.assertEquals('42', result.get('sample'));
    }

    @IsTest
    static void testScoreFormulaSurfacesTheDataCloudError() {
        MarketingDictionaryManagerController.testFieldRows = columns();
        MarketingDictionaryManagerController.testProbeResult = new Map<String, String>{ 'error' => 'division by zero' };
        try {
            MarketingDictionaryManagerController.testScoreFormula('Scores__dlm', 'DMO', '"Score__c" / 0');
            System.assert(false, 'Expected the Data360 error');
        } catch (AuraHandledException e) {
            System.assert(e.getMessage().contains('division by zero'), e.getMessage());
        }
    }
}
