@RestResource(urlMapping='/cc/v1/tag-dictionary')
global without sharing class CcTagDictionaryRest {
    private static final String RT_CONTENT_TAG = 'Content_Tag';
    private static final String RT_PRODUCT = 'Product';
    private static final String SUBTYPE_PRODUCT_FAMILY = 'Product Family';

    global class TagDictionaryResponse {
        global Boolean ok;
        global Integer count;
        global Datetime generatedAt;
        global List<DictionaryEntry> items;
    }

    global class DictionaryEntry {
        global String externalKey;
        global String coreRecordId;
        global String dimension;
        global String subGroup;
        global String category;
        global String categoryDescription;
        global String code;
        global String label;
        global String description;
        global String tooltipDescription;
        global Boolean isActive;
        global Decimal displayOrder;
        global Datetime sourceUpdatedAt;
    }

    @HttpGet
    global static TagDictionaryResponse getTagDictionary() {
        TagDictionaryResponse res = new TagDictionaryResponse();
        res.ok = true;
        res.generatedAt = Datetime.now();
        res.items = new List<DictionaryEntry>();

        for (Marketing_Dictionary__c rec : [
            SELECT Id, Name, Display_Order__c, LastModifiedDate
            FROM Marketing_Dictionary__c
            WHERE RecordType.DeveloperName = :RT_PRODUCT
              AND Dictionary_Sub_Type__c = :SUBTYPE_PRODUCT_FAMILY
            ORDER BY Display_Order__c ASC NULLS LAST, Name ASC
            LIMIT 500
        ]) {
            DictionaryEntry item = new DictionaryEntry();
            item.externalKey = 'pf_' + String.valueOf(rec.Id);
            item.coreRecordId = String.valueOf(rec.Id);
            item.dimension = 'Subject';
            item.subGroup = null;
            item.category = 'Product Family';
            item.categoryDescription = 'Product Family from Salesforce Core Marketing Dictionaries';
            item.code = null;
            item.label = rec.Name;
            item.description = rec.Name;
            item.tooltipDescription = rec.Name;
            item.isActive = true;
            item.displayOrder = rec.Display_Order__c;
            item.sourceUpdatedAt = rec.LastModifiedDate;
            res.items.add(item);
        }

        for (Marketing_Dictionary__c rec : [
            SELECT Id, Name, Tag_External_Key__c, Tag_Code__c, Tag_Dimension__c,
                   Tag_Sub_Group__c, Tag_Category__c, Tag_Category_Description__c,
                   Tag_Category_Ref__c, Tag_Category_Ref__r.Name, Tag_Category_Ref__r.Tag_Category_Description__c,
                   Tag_Description__c, Tag_Tooltip__c, Is_Active__c, Display_Order__c,
                   LastModifiedDate
            FROM Marketing_Dictionary__c
            WHERE RecordType.DeveloperName = :RT_CONTENT_TAG
            ORDER BY Tag_Dimension__c ASC, Tag_Sub_Group__c ASC NULLS LAST,
                     Tag_Category__c ASC NULLS LAST, Display_Order__c ASC NULLS LAST, Name ASC
            LIMIT 2000
        ]) {
            if (String.isBlank(rec.Tag_External_Key__c) || String.isBlank(rec.Tag_Dimension__c)) {
                continue;
            }
            DictionaryEntry item = new DictionaryEntry();
            item.externalKey = rec.Tag_External_Key__c;
            item.coreRecordId = String.valueOf(rec.Id);
            item.dimension = rec.Tag_Dimension__c;
            item.subGroup = rec.Tag_Sub_Group__c;
            if (rec.Tag_Category_Ref__c != null && rec.Tag_Category_Ref__r != null) {
                item.category = rec.Tag_Category_Ref__r.Name;
                item.categoryDescription = rec.Tag_Category_Ref__r.Tag_Category_Description__c;
            } else {
                item.category = rec.Tag_Category__c;
                item.categoryDescription = rec.Tag_Category_Description__c;
            }
            item.code = rec.Tag_Code__c;
            item.label = rec.Name;
            item.description = rec.Tag_Description__c;
            item.tooltipDescription = rec.Tag_Tooltip__c;
            item.isActive = rec.Is_Active__c == true;
            item.displayOrder = rec.Display_Order__c;
            item.sourceUpdatedAt = rec.LastModifiedDate;
            res.items.add(item);
        }

        res.count = res.items.size();
        return res;
    }
}