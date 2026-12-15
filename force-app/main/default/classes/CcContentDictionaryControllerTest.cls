@IsTest
private class CcContentDictionaryControllerTest {
    @IsTest
    static void listsDictionariesAndReadsEachList() {
        List<Map<String, String>> dictionaries = CcContentDictionaryController.getDictionaries();
        Set<String> keys = new Set<String>();
        for (Map<String, String> row : dictionaries) keys.add(row.get('value'));
        System.assert(keys.contains('intents'));
        System.assertEquals(0, CcContentDictionaryController.getDictionaryValues(null).size());
        System.assertEquals(0, CcContentDictionaryController.getDictionaryValues('missing').size());
        for (String key : keys) {
            System.assertNotEquals(null, CcContentDictionaryController.getDictionaryValues(key));
        }
    }
}
