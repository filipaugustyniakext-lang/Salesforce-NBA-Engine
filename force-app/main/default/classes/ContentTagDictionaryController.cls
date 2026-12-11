public with sharing class ContentTagDictionaryController {
    private static final String RT_CONTENT_TAG = 'Content_Tag';
    private static final String RT_TAG_CATEGORY = 'Tag_Category';
    private static final String RT_PRODUCT = 'Product';
    private static final String SUBTYPE_PRODUCT_FAMILY = 'Product Family';
    // Dimensions whose tags never carry a category.
    private static final Set<String> NO_CATEGORY_DIMENSIONS = new Set<String>{
        'Formality Tone', 'CTA Intensity', 'Styling'
    };

    public class DictionaryPayload {
        @AuraEnabled public List<SubjectItem> subjects;
        @AuraEnabled public List<TagItem> tags;
        @AuraEnabled public List<CategoryItem> categories;
    }

    public class SubjectItem {
        @AuraEnabled public Id id;
        @AuraEnabled public String name;
        @AuraEnabled public Boolean isActive;
        @AuraEnabled public Decimal displayOrder;
    }

    public class CategoryItem {
        @AuraEnabled public Id id;
        @AuraEnabled public String name;
        @AuraEnabled public String description;
        @AuraEnabled public String dimension;
        @AuraEnabled public Integer tagCount;
    }

    public class TagItem {
        @AuraEnabled public Id id;
        @AuraEnabled public String name;
        @AuraEnabled public String externalKey;
        @AuraEnabled public String code;
        @AuraEnabled public String dimension;
        @AuraEnabled public String subGroup;
        @AuraEnabled public Id categoryId;
        @AuraEnabled public String category;
        @AuraEnabled public String categoryDescription;
        @AuraEnabled public String description;
        @AuraEnabled public String tooltip;
        @AuraEnabled public Boolean isActive;
        @AuraEnabled public Decimal displayOrder;
        @AuraEnabled public Datetime lastModifiedDate;
    }

    @AuraEnabled(cacheable=false)
    public static DictionaryPayload getTagDictionaryData() {
        DictionaryPayload payload = new DictionaryPayload();
        payload.subjects = new List<SubjectItem>();
        payload.tags = new List<TagItem>();
        payload.categories = listAllCategories();

        for (Marketing_Dictionary__c rec : [
            SELECT Id, Name, Is_Active__c, Display_Order__c
            FROM Marketing_Dictionary__c
            WHERE RecordType.DeveloperName = :RT_PRODUCT
              AND Dictionary_Sub_Type__c = :SUBTYPE_PRODUCT_FAMILY
            ORDER BY Display_Order__c ASC NULLS LAST, Name ASC
            LIMIT 500
        ]) {
            SubjectItem item = new SubjectItem();
            item.id = rec.Id;
            item.name = rec.Name;
            // Product Family records do not use Is_Active__c (that field is for Activation Paths / Content Tags).
            item.isActive = true;
            item.displayOrder = rec.Display_Order__c;
            payload.subjects.add(item);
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
            payload.tags.add(toTagItem(rec));
        }

        return payload;
    }

    @AuraEnabled
    public static TagItem saveTag(Map<String, Object> input) {
        if (input == null) {
            throw err('Tag payload is required.');
        }

        Id recordId = parseId(input.get('id'));
        String name = trimStr(input.get('name'));
        String code = trimStr(input.get('code'));
        String dimension = trimStr(input.get('dimension'));
        String subGroup = trimStr(input.get('subGroup'));
        Id categoryId = parseId(input.get('categoryId'));
        String category = trimStr(input.get('category'));
        String description = trimStr(input.get('description'));
        String tooltip = trimStr(input.get('tooltip'));
        Boolean isActive = input.containsKey('isActive') ? Boolean.valueOf(input.get('isActive')) : true;
        Decimal displayOrder = parseDecimal(input.get('displayOrder'));

        if (String.isBlank(name)) {
            throw err('Tag Label (Name) is required.');
        }
        if (String.isBlank(dimension)) {
            throw err('Tag Dimension is required.');
        }
        if (String.isBlank(code)) {
            throw err('Tag Code is required (e.g. #tone_friendly).');
        }
        if (dimension != 'Context') {
            subGroup = null;
        }

        // Category: ignored for Tone/CTA/Styling; otherwise must be an existing Tag_Category of this dimension.
        Marketing_Dictionary__c categoryRec = null;
        if (!NO_CATEGORY_DIMENSIONS.contains(dimension)
            && (categoryId != null || !String.isBlank(category))) {
            categoryRec = findCategory(dimension, categoryId, category);
            if (categoryRec == null) {
                throw err('Category "' + (String.isBlank(category) ? String.valueOf(categoryId) : category)
                    + '" does not exist for dimension ' + dimension + '. Create it in the Categories section first.');
            }
        }

        Marketing_Dictionary__c rec;
        if (recordId != null) {
            List<Marketing_Dictionary__c> existing = [
                SELECT Id, Tag_External_Key__c
                FROM Marketing_Dictionary__c
                WHERE Id = :recordId AND RecordType.DeveloperName = :RT_CONTENT_TAG
                LIMIT 1
            ];
            if (existing.isEmpty()) {
                throw err('Content Tag record not found.');
            }
            rec = existing[0];
        } else {
            Id rtId = getContentTagRecordTypeId();
            rec = new Marketing_Dictionary__c(RecordTypeId = rtId);
            String extKey = trimStr(input.get('externalKey'));
            if (String.isBlank(extKey)) {
                extKey = deriveExternalKey(code, name);
            }
            rec.Tag_External_Key__c = extKey;
        }

        rec.Name = name;
        rec.Tag_Code__c = code;
        rec.Tag_Dimension__c = dimension;
        rec.Tag_Sub_Group__c = String.isBlank(subGroup) ? null : subGroup;
        rec.Tag_Category_Ref__c = categoryRec == null ? null : categoryRec.Id;
        // Legacy text kept in sync for backward compatibility. Tag_Category_Description__c is no longer written from the tag form.
        rec.Tag_Category__c = categoryRec == null ? null : categoryRec.Name;
        rec.Tag_Description__c = String.isBlank(description) ? null : description;
        rec.Tag_Tooltip__c = String.isBlank(tooltip) ? null : tooltip;
        rec.Is_Active__c = isActive;
        rec.Display_Order__c = displayOrder;

        try {
            if (recordId != null) {
                update rec;
            } else {
                insert rec;
            }
        } catch (DmlException e) {
            throw err(e.getDmlMessage(0));
        }

        return toTagItem(queryTag(rec.Id));
    }

    @AuraEnabled
    public static TagItem toggleTagActive(Id recordId, Boolean isActive) {
        if (recordId == null) {
            throw err('Record Id is required.');
        }
        List<Marketing_Dictionary__c> existing = [
            SELECT Id, Is_Active__c
            FROM Marketing_Dictionary__c
            WHERE Id = :recordId AND RecordType.DeveloperName = :RT_CONTENT_TAG
            LIMIT 1
        ];
        if (existing.isEmpty()) {
            throw err('Content Tag record not found.');
        }
        existing[0].Is_Active__c = isActive == true;
        update existing[0];

        return toTagItem(queryTag(recordId));
    }

    @AuraEnabled
    public static Integer updateCategoryDescription(String dimension, String subGroup, String category, String description) {
        if (String.isBlank(dimension) || String.isBlank(category)) {
            throw err('Dimension and Category are required.');
        }
        String normSub = String.isBlank(subGroup) ? null : subGroup.trim();
        String normCat = category.trim();
        String normDesc = String.isBlank(description) ? null : description.trim();

        List<Marketing_Dictionary__c> rows = [
            SELECT Id, Tag_Category_Description__c
            FROM Marketing_Dictionary__c
            WHERE RecordType.DeveloperName = :RT_CONTENT_TAG
              AND Tag_Dimension__c = :dimension.trim()
              AND Tag_Sub_Group__c = :normSub
              AND Tag_Category__c = :normCat
            LIMIT 500
        ];
        for (Marketing_Dictionary__c r : rows) {
            r.Tag_Category_Description__c = normDesc;
        }
        if (!rows.isEmpty()) {
            update rows;
        }
        return rows.size();
    }

    // ---------- Category dictionary ----------

    @AuraEnabled(cacheable=false)
    public static List<CategoryItem> listCategories(String dimension) {
        if (String.isBlank(dimension)) {
            throw err('Dimension is required.');
        }
        List<CategoryItem> out = new List<CategoryItem>();
        for (CategoryItem c : listAllCategories()) {
            if (c.dimension == dimension.trim()) {
                out.add(c);
            }
        }
        return out;
    }

    @AuraEnabled
    public static CategoryItem saveCategory(Id id, String dimension, String name, String description) {
        String dim = trimStr(dimension);
        String catName = trimStr(name);
        String descr = trimStr(description);
        if (String.isBlank(catName)) {
            throw err('Category name is required.');
        }
        if (String.isBlank(dim)) {
            throw err('Category dimension is required.');
        }
        if (NO_CATEGORY_DIMENSIONS.contains(dim) || dim == 'Subject') {
            throw err('Dimension ' + dim + ' does not use categories.');
        }

        // Uniqueness of (dimension, name); SOQL text equality is case-insensitive.
        List<Marketing_Dictionary__c> dups = [
            SELECT Id FROM Marketing_Dictionary__c
            WHERE RecordType.DeveloperName = :RT_TAG_CATEGORY
              AND Tag_Dimension__c = :dim AND Name = :catName
              AND Id != :id
            LIMIT 1
        ];
        if (!dups.isEmpty()) {
            throw err('Category "' + catName + '" already exists in dimension ' + dim + '.');
        }

        Marketing_Dictionary__c rec;
        String oldName = null;
        if (id != null) {
            List<Marketing_Dictionary__c> existing = [
                SELECT Id, Name, Tag_Dimension__c
                FROM Marketing_Dictionary__c
                WHERE Id = :id AND RecordType.DeveloperName = :RT_TAG_CATEGORY
                LIMIT 1
            ];
            if (existing.isEmpty()) {
                throw err('Category not found.');
            }
            rec = existing[0];
            oldName = rec.Name;
            if (rec.Tag_Dimension__c != dim) {
                throw err('A category cannot be moved to another dimension.');
            }
        } else {
            rec = new Marketing_Dictionary__c(RecordTypeId = getRecordTypeId(RT_TAG_CATEGORY));
            rec.Tag_Dimension__c = dim;
        }
        rec.Name = catName;
        rec.Tag_Category_Description__c = String.isBlank(descr) ? null : descr;

        try {
            if (id != null) {
                update rec;
            } else {
                insert rec;
            }
            // Keep legacy text on referencing tags in sync after a rename.
            if (oldName != null && oldName != catName) {
                List<Marketing_Dictionary__c> tags = [
                    SELECT Id FROM Marketing_Dictionary__c
                    WHERE Tag_Category_Ref__c = :rec.Id
                    LIMIT 2000
                ];
                for (Marketing_Dictionary__c t : tags) {
                    t.Tag_Category__c = catName;
                }
                if (!tags.isEmpty()) {
                    update tags;
                }
            }
        } catch (DmlException e) {
            throw err(e.getDmlMessage(0));
        }

        for (CategoryItem c : listAllCategories()) {
            if (c.id == rec.Id) {
                return c;
            }
        }
        return null;
    }

    @AuraEnabled
    public static void deleteCategory(Id id) {
        if (id == null) {
            throw err('Category Id is required.');
        }
        List<Marketing_Dictionary__c> existing = [
            SELECT Id, Name FROM Marketing_Dictionary__c
            WHERE Id = :id AND RecordType.DeveloperName = :RT_TAG_CATEGORY
            LIMIT 1
        ];
        if (existing.isEmpty()) {
            throw err('Category not found.');
        }
        Integer refs = [SELECT COUNT() FROM Marketing_Dictionary__c WHERE Tag_Category_Ref__c = :id];
        if (refs > 0) {
            throw err('Category "' + existing[0].Name + '" is still used by ' + refs
                + ' tag(s). Reassign or clear the category on those tags before deleting it.');
        }
        try {
            delete existing[0];
        } catch (DmlException e) {
            throw err(e.getDmlMessage(0));
        }
    }

    private static List<CategoryItem> listAllCategories() {
        Map<Id, Integer> counts = new Map<Id, Integer>();
        for (AggregateResult ar : [
            SELECT Tag_Category_Ref__c ref, COUNT(Id) cnt
            FROM Marketing_Dictionary__c
            WHERE Tag_Category_Ref__c != null
            GROUP BY Tag_Category_Ref__c
        ]) {
            counts.put((Id) ar.get('ref'), (Integer) ar.get('cnt'));
        }
        List<CategoryItem> out = new List<CategoryItem>();
        for (Marketing_Dictionary__c rec : [
            SELECT Id, Name, Tag_Dimension__c, Tag_Category_Description__c
            FROM Marketing_Dictionary__c
            WHERE RecordType.DeveloperName = :RT_TAG_CATEGORY
            ORDER BY Tag_Dimension__c ASC, Name ASC
            LIMIT 2000
        ]) {
            CategoryItem c = new CategoryItem();
            c.id = rec.Id;
            c.name = rec.Name;
            c.description = rec.Tag_Category_Description__c;
            c.dimension = rec.Tag_Dimension__c;
            c.tagCount = counts.containsKey(rec.Id) ? counts.get(rec.Id) : 0;
            out.add(c);
        }
        return out;
    }

    private static Marketing_Dictionary__c findCategory(String dimension, Id categoryId, String categoryName) {
        List<Marketing_Dictionary__c> rows;
        if (categoryId != null) {
            rows = [
                SELECT Id, Name FROM Marketing_Dictionary__c
                WHERE Id = :categoryId AND RecordType.DeveloperName = :RT_TAG_CATEGORY
                  AND Tag_Dimension__c = :dimension
                LIMIT 1
            ];
        } else {
            rows = [
                SELECT Id, Name FROM Marketing_Dictionary__c
                WHERE Name = :categoryName AND RecordType.DeveloperName = :RT_TAG_CATEGORY
                  AND Tag_Dimension__c = :dimension
                LIMIT 1
            ];
        }
        return rows.isEmpty() ? null : rows[0];
    }

    private static Marketing_Dictionary__c queryTag(Id recordId) {
        return [
            SELECT Id, Name, Tag_External_Key__c, Tag_Code__c, Tag_Dimension__c,
                   Tag_Sub_Group__c, Tag_Category__c, Tag_Category_Description__c,
                   Tag_Category_Ref__c, Tag_Category_Ref__r.Name, Tag_Category_Ref__r.Tag_Category_Description__c,
                   Tag_Description__c, Tag_Tooltip__c, Is_Active__c, Display_Order__c,
                   LastModifiedDate
            FROM Marketing_Dictionary__c
            WHERE Id = :recordId
            LIMIT 1
        ];
    }

    private static TagItem toTagItem(Marketing_Dictionary__c rec) {
        TagItem item = new TagItem();
        item.id = rec.Id;
        item.name = rec.Name;
        item.externalKey = rec.Tag_External_Key__c;
        item.code = rec.Tag_Code__c;
        item.dimension = rec.Tag_Dimension__c;
        item.subGroup = rec.Tag_Sub_Group__c;
        item.categoryId = rec.Tag_Category_Ref__c;
        if (rec.Tag_Category_Ref__c != null && rec.Tag_Category_Ref__r != null) {
            item.category = rec.Tag_Category_Ref__r.Name;
            item.categoryDescription = rec.Tag_Category_Ref__r.Tag_Category_Description__c;
        } else {
            item.category = rec.Tag_Category__c;
            item.categoryDescription = rec.Tag_Category_Description__c;
        }
        item.description = rec.Tag_Description__c;
        item.tooltip = rec.Tag_Tooltip__c;
        item.isActive = rec.Is_Active__c != false;
        item.displayOrder = rec.Display_Order__c;
        item.lastModifiedDate = rec.LastModifiedDate;
        return item;
    }

    private static Id getContentTagRecordTypeId() {
        return getRecordTypeId(RT_CONTENT_TAG);
    }

    private static Id getRecordTypeId(String devName) {
        Map<String, Schema.RecordTypeInfo> rtMap =
            Schema.SObjectType.Marketing_Dictionary__c.getRecordTypeInfosByDeveloperName();
        if (!rtMap.containsKey(devName)) {
            throw err(devName + ' RecordType is not configured on Marketing_Dictionary__c.');
        }
        return rtMap.get(devName).getRecordTypeId();
    }

    private static String deriveExternalKey(String code, String name) {
        String raw = String.isNotBlank(code) ? code : name;
        String cleaned = raw.toLowerCase().replaceAll('[^a-z0-9_]+', '_').replaceAll('^_+|_+$', '');
        if (String.isBlank(cleaned)) {
            cleaned = 'tag_' + String.valueOf(Datetime.now().getTime());
        }
        return cleaned.length() > 100 ? cleaned.substring(0, 100) : cleaned;
    }

    private static AuraHandledException err(String msg) {
        AuraHandledException e = new AuraHandledException(msg);
        e.setMessage(msg);
        return e;
    }

    private static String trimStr(Object val) {
        return val == null ? null : String.valueOf(val).trim();
    }

    private static Id parseId(Object val) {
        String s = trimStr(val);
        return String.isBlank(s) ? null : Id.valueOf(s);
    }

    private static Decimal parseDecimal(Object val) {
        if (val == null || String.isBlank(String.valueOf(val))) {
            return null;
        }
        return Decimal.valueOf(String.valueOf(val).trim());
    }
}