/**
 * Value lists a button binding can point at. Keys match CONTENT_DICTIONARIES in c/ccTemplateSchema.
 * Intents come from the App tab (Channel_Banner_Intent__c). The other lists are Marketing Dictionary rows.
 */
public with sharing class CcContentDictionaryController {
    private static final Map<String, String> SUBTYPES = new Map<String, String>{
        'topics' => 'Topic',
        'productFamilies' => 'Product Family',
        'familyOfNeeds' => 'Family of Needs',
        'campaignTypes' => 'Campaign Type',
        'campaignGroups' => 'Campaign Group',
        'topicGroups' => 'Topic Group',
        'salesProcessTypes' => 'Sales Process Type',
        'customerTypes' => 'Customer Type',
        'audienceTypes' => 'Audience Type',
        'productTypes' => 'Product Type',
        'locales' => 'Locale'
    };
    private static final Map<String, String> RECORD_TYPES = new Map<String, String>{
        'offers' => 'Offer',
        'channels' => 'Channel',
        'contentTags' => 'Content_Tag'
    };

    @AuraEnabled(cacheable=true)
    public static List<Map<String, String>> getDictionaries() {
        List<Map<String, String>> rows = new List<Map<String, String>>();
        rows.add(option('Intents', 'intents'));
        rows.add(option('Topics', 'topics'));
        rows.add(option('Product families', 'productFamilies'));
        rows.add(option('Families of needs', 'familyOfNeeds'));
        rows.add(option('Campaign types', 'campaignTypes'));
        rows.add(option('Campaign groups', 'campaignGroups'));
        rows.add(option('Topic groups', 'topicGroups'));
        rows.add(option('Sales process types', 'salesProcessTypes'));
        rows.add(option('Customer types', 'customerTypes'));
        rows.add(option('Audience types', 'audienceTypes'));
        rows.add(option('Product types', 'productTypes'));
        rows.add(option('Locales', 'locales'));
        rows.add(option('Offers', 'offers'));
        rows.add(option('Channels', 'channels'));
        rows.add(option('Content tags', 'contentTags'));
        return rows;
    }

    @AuraEnabled(cacheable=true)
    public static List<Map<String, String>> getDictionaryValues(String dictionaryKey) {
        if (dictionaryKey == 'intents') return intentValues();
        if (SUBTYPES.containsKey(dictionaryKey)) return dictionaryValues(SUBTYPES.get(dictionaryKey), null);
        if (RECORD_TYPES.containsKey(dictionaryKey)) return dictionaryValues(null, RECORD_TYPES.get(dictionaryKey));
        return new List<Map<String, String>>();
    }

    private static List<Map<String, String>> intentValues() {
        List<Map<String, String>> rows = new List<Map<String, String>>();
        for (Channel_Banner_Intent__c intent : [
            SELECT Name, Intent_Target__r.Name
            FROM Channel_Banner_Intent__c
            WHERE Name != null
            ORDER BY Name ASC
            LIMIT 2000
        ]) {
            String label = intent.Name;
            if (intent.Intent_Target__r != null && String.isNotBlank(intent.Intent_Target__r.Name)) {
                label += ' — ' + intent.Intent_Target__r.Name;
            }
            rows.add(option(label, intent.Id));
        }
        return rows;
    }

    private static List<Map<String, String>> dictionaryValues(String subtype, String recordType) {
        List<Marketing_Dictionary__c> records;
        if (String.isNotBlank(subtype)) {
            records = [
                SELECT Name
                FROM Marketing_Dictionary__c
                WHERE Dictionary_Sub_Type__c = :subtype
                AND Is_Active__c = true
                AND Name != null
                ORDER BY Name ASC
                LIMIT 2000
            ];
        } else {
            records = [
                SELECT Name
                FROM Marketing_Dictionary__c
                WHERE RecordType.DeveloperName = :recordType
                AND Is_Active__c = true
                AND Name != null
                ORDER BY Name ASC
                LIMIT 2000
            ];
        }
        List<Map<String, String>> rows = new List<Map<String, String>>();
        for (Marketing_Dictionary__c record : records) {
            rows.add(option(record.Name, record.Id));
        }
        return rows;
    }

    private static Map<String, String> option(String label, String value) {
        return new Map<String, String>{ 'label' => label, 'value' => value };
    }
}
