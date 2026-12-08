public with sharing class CopyCockpitController {

    @AuraEnabled(cacheable=false)
    public static List<CC_Message_Metadata__c> getMessagesByChannelType(String channelType) {
        return getMessagesForDictionaryChannel(null, channelType);
    }

    /**
     * Messages for one Marketing Dictionary channel (Copy Center sidebar tab).
     * Matches {@link MarketingDictionaryDeleteGuard} dependency scoping.
     */
    @AuraEnabled(cacheable=false)
    public static List<CC_Message_Metadata__c> getMessagesForDictionaryChannel(
        String channelName,
        String channelType
    ) {
        if (String.isBlank(channelName) && String.isBlank(channelType)) {
            return new List<CC_Message_Metadata__c>();
        }
        if (String.isBlank(channelName)) {
            return [
                SELECT Id, Name,
                       Channel__c, Channel_Type__c,
                       Status__c,
                       Subject__c,
                       Version__c,
                       Language__c,
                       Valid_From__c, Valid_To__c,
                       Offer__c, Offer__r.Name,
                       Product_Family__c, Product_Family__r.Name,
                       Campaign__c, Campaign__r.Name,
                       Is_Active__c,
                       Block_Count__c,
                       Display_Probability__c,
                       Display_Probability_Manual__c,
                       Scheduled_Action__c,
                       Scheduled_At__c,
                       Scheduled_Status__c,
                       Scheduled_From_Status__c,
                       Scheduled_To_Status__c,
                       Message_Variant_Id__c,
                       Message_Variant__c,
                       MessageVariantId__c,
                       MessageName__c,
                       MessageVariant__c,
                       Source_Template__c, Source_Template__r.Name,
                       Business_Template__c, Business_Template__r.Name,
                       Draft_Version_Id__c, CurrentMessageVariantVersionNumber__c, Scheduled_Change_Id__c,
                       Published_At__c,
                       MCE_Updated_At__c,
                       MCE_Last_Modified_By__c,
                       LastModifiedBy__c,
                       LastModifiedAt__c,
                       UpdatedAt__c,
                       CreatedDate, LastModifiedDate
                FROM CC_Message_Metadata__c
                WHERE Channel_Type__c = :channelType
                  AND Is_Business_Template__c = false
                ORDER BY Name ASC, Version__c ASC NULLS LAST
                LIMIT 2000
            ];
        }
        Integer typeChannelCount = String.isBlank(channelType)
            ? 0
            : [
                SELECT COUNT()
                FROM Marketing_Dictionary__c
                WHERE RecordType.DeveloperName = 'Channel'
                AND Name = :channelType
            ];
        if (typeChannelCount <= 1 && String.isNotBlank(channelType)) {
            return [
                SELECT Id, Name,
                       Channel__c, Channel_Type__c,
                       Status__c,
                       Subject__c,
                       Version__c,
                       Language__c,
                       Valid_From__c, Valid_To__c,
                       Offer__c, Offer__r.Name,
                       Product_Family__c, Product_Family__r.Name,
                       Campaign__c, Campaign__r.Name,
                       Is_Active__c,
                       Block_Count__c,
                       Display_Probability__c,
                       Display_Probability_Manual__c,
                       Scheduled_Action__c,
                       Scheduled_At__c,
                       Scheduled_Status__c,
                       Scheduled_From_Status__c,
                       Scheduled_To_Status__c,
                       Message_Variant_Id__c,
                       Message_Variant__c,
                       MessageVariantId__c,
                       MessageName__c,
                       MessageVariant__c,
                       Source_Template__c, Source_Template__r.Name,
                       Business_Template__c, Business_Template__r.Name,
                       Draft_Version_Id__c, CurrentMessageVariantVersionNumber__c, Scheduled_Change_Id__c,
                       Published_At__c,
                       MCE_Updated_At__c,
                       MCE_Last_Modified_By__c,
                       LastModifiedBy__c,
                       LastModifiedAt__c,
                       UpdatedAt__c,
                       CreatedDate, LastModifiedDate
                FROM CC_Message_Metadata__c
                WHERE (
                       Channel__c = :channelName
                       OR (
                           (Channel__c = null OR Channel__c = '')
                           AND Channel_Type__c = :channelType
                       )
                   )
                  AND Is_Business_Template__c = false
                ORDER BY Name ASC, Version__c ASC NULLS LAST
                LIMIT 2000
            ];
        }
        return [
            SELECT Id, Name,
                   Channel__c, Channel_Type__c,
                   Status__c,
                   Subject__c,
                   Version__c,
                   Language__c,
                   Valid_From__c, Valid_To__c,
                   Offer__c, Offer__r.Name,
                   Product_Family__c, Product_Family__r.Name,
                   Campaign__c, Campaign__r.Name,
                   Is_Active__c,
                   Block_Count__c,
                   Display_Probability__c,
                   Display_Probability_Manual__c,
                   Scheduled_Action__c,
                   Scheduled_At__c,
                   Scheduled_Status__c,
                   Scheduled_From_Status__c,
                   Scheduled_To_Status__c,
                   Message_Variant_Id__c,
                   Message_Variant__c,
                   MessageVariantId__c,
                   MessageName__c,
                   MessageVariant__c,
                   Source_Template__c, Source_Template__r.Name,
                   Business_Template__c, Business_Template__r.Name,
                   Published_At__c,
                   MCE_Updated_At__c,
                   MCE_Last_Modified_By__c,
                   LastModifiedBy__c,
                   LastModifiedAt__c,
                   UpdatedAt__c,
                   CreatedDate, LastModifiedDate
            FROM CC_Message_Metadata__c
            WHERE Channel__c = :channelName
              AND Is_Business_Template__c = false
            ORDER BY Name ASC, Version__c ASC NULLS LAST
            LIMIT 2000
        ];
    }

    /**
     * Business Templates of one channel type (Copy Center "Business Templates" tab and the creation method picker).
     * They are matched on the channel type only, as a template can be used for any dictionary channel of that type.
     */
    @AuraEnabled(cacheable=false)
    public static List<CC_Message_Metadata__c> getBusinessTemplates(String channelType) {
        if (String.isBlank(channelType)) {
            return new List<CC_Message_Metadata__c>();
        }
        return [
            SELECT Id, Name,
                   Channel__c, Channel_Type__c,
                   Status__c,
                   Subject__c,
                   Version__c,
                   Language__c,
                   Offer__c, Offer__r.Name,
                   Product_Family__c, Product_Family__r.Name,
                   MessageName__c,
                   MessageVariant__c,
                   Message_Variant__c,
                   MessageVariantId__c,
                   Message_Variant_Id__c,
                   Message_Settings_JSON__c,
                   Source_Template__c, Source_Template__r.Name,
                   Source_Message__c, Source_Message__r.Name,
                   Block_Count__c,
                   MCE_Last_Modified_By__c,
                   LastModifiedBy__c,
                   LastModifiedAt__c,
                   UpdatedAt__c,
                   CreatedDate, LastModifiedDate
            FROM CC_Message_Metadata__c
            WHERE Channel_Type__c = :channelType
              AND Is_Business_Template__c = true
            ORDER BY Name ASC
            LIMIT 2000
        ];
    }

    /** Number of messages using each Business Template of a channel type as their source, keyed by template Id. */
    @AuraEnabled(cacheable=false)
    public static Map<String, Integer> getBusinessTemplateUsage(String channelType) {
        Map<String, Integer> result = new Map<String, Integer>();
        if (String.isBlank(channelType)) {
            return result;
        }
        Set<Id> templateIds = new Map<Id, CC_Message_Metadata__c>([
            SELECT Id FROM CC_Message_Metadata__c
            WHERE Channel_Type__c = :channelType AND Is_Business_Template__c = true
            LIMIT 2000
        ]).keySet();
        Map<Id, Integer> counts = CcBusinessTemplate.usageCounts(templateIds, null);
        for (Id templateId : counts.keySet()) {
            result.put(String.valueOf(templateId), counts.get(templateId));
        }
        return result;
    }

    /** The Business Template already saved from this message (Source_Message__c), or null. */
    @AuraEnabled(cacheable=false)
    public static CC_Message_Metadata__c getExistingBusinessTemplate(Id sourceId) {
        if (sourceId == null) {
            return null;
        }
        List<CC_Message_Metadata__c> rows = [
            SELECT Id, Name, MessageName__c
            FROM CC_Message_Metadata__c
            WHERE Is_Business_Template__c = true AND Source_Message__c = :sourceId
            ORDER BY CreatedDate ASC
            LIMIT 1
        ];
        return rows.isEmpty() ? null : rows[0];
    }

    public class SaveBusinessTemplateResult {
        @AuraEnabled public Id id;
        @AuraEnabled public Boolean updated = false;
    }

    /**
     * Saves one message variant as a Business Template: a master row with a single variant that carries the
     * preset (source template, product family, offer, subject, settings, placeholders and the current content).
     * When a Business Template was already saved from this message (Source_Message__c) that record is updated
     * instead of creating a new one. Business Templates have no lifecycle and are never pushed to MCE.
     */
    @AuraEnabled
    public static SaveBusinessTemplateResult saveAsBusinessTemplate(Id sourceId, String templateName) {
        try {
            if (sourceId == null) {
                throw new AuraHandledException('Select the message variant to save as a Business Template.');
            }
            String name = String.isBlank(templateName) ? '' : templateName.trim();
            if (String.isBlank(name)) {
                throw new AuraHandledException('Business Template name is required.');
            }
            if (name.length() > 80) {
                throw new AuraHandledException('Business Template name can have at most 80 characters.');
            }
            CC_Message_Metadata__c src = [
                SELECT Id, Name, Is_Business_Template__c, Channel__c, Channel_Type__c, Subject__c, Body__c, Language__c,
                       Source_Template__c, Canvas_Blocks_JSON__c, Offer__c, Product_Family__c,
                       Message_Settings_JSON__c, Message_Type__c
                FROM CC_Message_Metadata__c
                WHERE Id = :sourceId
                LIMIT 1
            ];
            if (CcBusinessTemplate.isBusinessTemplate(src)) {
                throw new AuraHandledException('A Business Template cannot be saved as another Business Template.');
            }
            List<CC_Message_Metadata__c> existingTemplates = [
                SELECT Id FROM CC_Message_Metadata__c
                WHERE Is_Business_Template__c = true AND Source_Message__c = :src.Id
                ORDER BY CreatedDate ASC
                LIMIT 1
            ];
            Id existingId = existingTemplates.isEmpty() ? null : existingTemplates[0].Id;
            if (![
                SELECT Id FROM CC_Message_Metadata__c
                WHERE Is_Business_Template__c = true
                  AND Channel_Type__c = :src.Channel_Type__c
                  AND Id != :existingId
                  AND (Name = :name OR MessageName__c = :name)
                LIMIT 1
            ].isEmpty()) {
                throw new AuraHandledException('A Business Template named "' + name + '" already exists for this channel.');
            }

            SaveBusinessTemplateResult result = new SaveBusinessTemplateResult();
            CC_Message_Metadata__c template = new CC_Message_Metadata__c(
                Is_Business_Template__c = true,
                Name = name,
                MessageName__c = name,
                Source_Message__c = src.Id,
                Version__c = 1,
                MessageVariant__c = 1,
                Message_Variant__c = '1',
                Status__c = 'Draft',
                Channel__c = src.Channel__c,
                Channel_Type__c = src.Channel_Type__c,
                Message_Type__c = src.Message_Type__c,
                Language__c = src.Language__c,
                Subject__c = src.Subject__c,
                Body__c = src.Body__c,
                Source_Template__c = src.Source_Template__c,
                Offer__c = src.Offer__c,
                Product_Family__c = src.Product_Family__c,
                Message_Settings_JSON__c = src.Message_Settings_JSON__c,
                Canvas_Blocks_JSON__c = src.Canvas_Blocks_JSON__c
            );
            if (existingId == null) {
                String variantGuid = generateMessageVariantGuid();
                template.MessageVariantId__c = variantGuid;
                template.Message_Variant_Id__c = variantGuid;
                CopyCockpitModificationService.insertMetadata(template);
            } else {
                template.Id = existingId;
                CopyCockpitModificationService.updateMetadata(template);
                CcMessageLifecycleService.deleteRelatedRecords(new Set<Id>{ existingId });
                result.updated = true;
            }
            CcMessageLifecycleService.copyCurrentContent(src.Id, template.Id);
            result.id = template.Id;
            return result;
        } catch (AuraHandledException e) {
            throw e;
        } catch (Exception e) {
            throw new AuraHandledException('Save as Business Template failed: ' + e.getMessage());
        }
    }

    /** Number of activated versions (CC_Message_History__c snapshots) per message variant Id. */
    @AuraEnabled(cacheable=false)
    public static Map<String, Integer> getVersionCountsByMessageIds(List<String> messageIds) {
        Map<String, Integer> counts = new Map<String, Integer>();
        if (messageIds == null || messageIds.isEmpty()) return counts;
        for (String mid : messageIds) counts.put(mid, 0);
        for (AggregateResult row : [
            SELECT Message_Metadata__c messageId, COUNT_DISTINCT(MessageVariantVersionId__c) total
            FROM CC_Message_History__c
            WHERE Message_Metadata__c IN :messageIds
            GROUP BY Message_Metadata__c
        ]) {
            counts.put(String.valueOf(row.get('messageId')), (Integer) row.get('total'));
        }
        return counts;
    }

    @AuraEnabled(cacheable=true)
    public static List<Offer__c> getActiveOffers() {
        return [
            SELECT Id, Name, Country_Code__c
            FROM Offer__c
            WHERE Is_Active__c = true
            ORDER BY Name ASC
            LIMIT 1000
        ];
    }

    @AuraEnabled(cacheable=true)
    public static List<Marketing_Dictionary__c> getProductFamilies() {
        return [
            SELECT Id, Name
            FROM Marketing_Dictionary__c
            WHERE RecordType.DeveloperName = 'Product'
            AND Dictionary_Sub_Type__c = 'Product Family'
            ORDER BY Name ASC
            LIMIT 500
        ];
    }

    /** Active locale tokens (countryCode-languageCode) for Copy Center message naming. */
    @AuraEnabled(cacheable=true)
    public static List<Marketing_Dictionary__c> getMarketingLocales() {
        return [
            SELECT Id, Name, Topic_Description__c, Is_Active__c, Is_Default__c
            FROM Marketing_Dictionary__c
            WHERE RecordType.DeveloperName = 'Campaign'
              AND Dictionary_Sub_Type__c = 'Locale'
              AND Is_Active__c = true
            ORDER BY Name ASC
            LIMIT 500
        ];
    }

    @AuraEnabled(cacheable=true)
    public static List<Channel_Banner_Placement__c> getPlaceholders() {
        return [
            SELECT Id, Name, Product_Family_Dict__c
            FROM Channel_Banner_Placement__c
            ORDER BY Name ASC
            LIMIT 200
        ];
    }

    @AuraEnabled(cacheable=false)
    public static List<Offer__c> getActiveOffersByFamily(String familyName) {
        if (String.isBlank(familyName)) return new List<Offer__c>();
        Set<Id> offerIds = new Set<Id>();
        for (Offer_Version__c v : [
            SELECT Offer_Lookup__c
            FROM Offer_Version__c
            WHERE Is_Active__c = true
            AND Product_Family_Name__c = :familyName
            AND Offer_Lookup__c != null
        ]) {
            offerIds.add(v.Offer_Lookup__c);
        }
        if (offerIds.isEmpty()) return new List<Offer__c>();
        return [
            SELECT Id, Name, Country_Code__c
            FROM Offer__c
            WHERE Id IN :offerIds
            AND Is_Active__c = true
            ORDER BY Name ASC
            LIMIT 500
        ];
    }

    @AuraEnabled(cacheable=false)
    public static Marketing_Dictionary__c getProductFamilyForOffer(Id offerId) {
        if (offerId == null) return null;
        List<Offer_Version__c> versions = [
            SELECT Product_Family_Name__c
            FROM Offer_Version__c
            WHERE Offer_Lookup__c = :offerId
            AND Is_Active__c = true
            AND Product_Family_Name__c != null
            ORDER BY LastModifiedDate DESC
            LIMIT 1
        ];
        if (versions.isEmpty()) return null;
        List<Marketing_Dictionary__c> families = [
            SELECT Id, Name
            FROM Marketing_Dictionary__c
            WHERE Name = :versions[0].Product_Family_Name__c
            AND RecordType.DeveloperName = 'Product'
            AND Dictionary_Sub_Type__c = 'Product Family'
            LIMIT 1
        ];
        return families.isEmpty() ? null : families[0];
    }

    @AuraEnabled(cacheable=false)
    public static void saveMasterRowSettings(String settingsJson) {
        try {
            Map<String, Object> data = (Map<String, Object>) JSON.deserializeUntyped(settingsJson);
            String offerId = (String) data.get('offerId');
            String familyId = (String) data.get('productFamilyId');
            String sourceTemplateId = (String) data.get('sourceTemplateId');
            String businessTemplateRaw = data.get('businessTemplateId') == null ? null : String.valueOf(data.get('businessTemplateId'));
            Id businessTemplateId = String.isNotBlank(businessTemplateRaw) ? Id.valueOf(businessTemplateRaw) : null;
            Boolean allowUnsupported = data.get('allowUnsupported') == true;
            Id validatedTemplateId = null;
            if (businessTemplateId != null || String.isNotBlank(sourceTemplateId)) {
                validatedTemplateId = resolveTargetTemplate(
                    String.isNotBlank(sourceTemplateId) ? Id.valueOf(sourceTemplateId) : null, businessTemplateId
                );
            }
            List<Object> variantIds = (List<Object>) data.get('variantIds');
            if (variantIds == null) {
                List<Object> variantsList = (List<Object>) data.get('variants');
                variantIds = new List<Object>();
                if (variantsList != null) {
                    for (Object varObj : variantsList) {
                        Map<String, Object> varData = (Map<String, Object>) varObj;
                        variantIds.add(varData.get('id'));
                    }
                }
            }

            Boolean updatePlaceholders = data.get('placeholderIds') instanceof List<Object>;
            List<Object> placeholderIds = updatePlaceholders ? (List<Object>) data.get('placeholderIds') : null;
            Map<Id, String> settingsByVariant = new Map<Id, String>();
            if (updatePlaceholders) {
                Set<Id> variantIdSet = new Set<Id>();
                for (Object idObj : variantIds) {
                    if (idObj != null) {
                        variantIdSet.add((Id) idObj);
                    }
                }
                for (CC_Message_Metadata__c existing : [
                    SELECT Id, Message_Settings_JSON__c FROM CC_Message_Metadata__c WHERE Id IN :variantIdSet
                ]) {
                    settingsByVariant.put(existing.Id, existing.Message_Settings_JSON__c);
                }
            }

            List<CC_Message_Metadata__c> toUpdate = new List<CC_Message_Metadata__c>();
            for (Object idObj : variantIds) {
                if (idObj == null) {
                    continue;
                }
                CC_Message_Metadata__c rec = new CC_Message_Metadata__c();
                rec.Id = (Id) idObj;
                rec.Product_Family__c = String.isNotBlank(familyId) ? (Id) familyId : null;
                rec.Offer__c = String.isNotBlank(offerId) ? (Id) offerId : null;
                if (updatePlaceholders) {
                    rec.Message_Settings_JSON__c = withPlaceholderIds(settingsByVariant.get(rec.Id), placeholderIds);
                }
                toUpdate.add(rec);
            }

            if (!toUpdate.isEmpty()) {
                if (validatedTemplateId != null) {
                    Set<Id> allIds = new Set<Id>();
                    for (CC_Message_Metadata__c rec : toUpdate) {
                        allIds.add(rec.Id);
                    }
                    Set<Id> changing = messagesNeedingTemplateChange(allIds, validatedTemplateId, businessTemplateId);
                    if (!changing.isEmpty()) {
                        assertCanAssignSourceTemplate(changing);
                        CcMessageLifecycleService.changeSourceTemplates(changing, validatedTemplateId, businessTemplateId, allowUnsupported);
                    }
                }
                CopyCockpitModificationService.updateMetadata(toUpdate);
            }
        } catch (Exception e) {
            throw CcBusinessTemplate.error('Save failed: ' + e.getMessage());
        }
    }

    /**
     * Banner placeholders chosen for a message live in Message_Settings_JSON__c as "placeholderIds", in the order
     * they were selected. Other keys of that JSON are kept as they are.
     */
    @TestVisible
    private static String withPlaceholderIds(String existingJson, List<Object> placeholderIds) {
        Map<String, Object> settings = new Map<String, Object>();
        if (String.isNotBlank(existingJson)) {
            Object parsed;
            try {
                parsed = JSON.deserializeUntyped(existingJson);
            } catch (Exception e) {
                throw new AuraHandledException('The message settings are not valid JSON, placeholders were not saved.');
            }
            if (!(parsed instanceof Map<String, Object>)) {
                throw new AuraHandledException('The message settings are not a JSON object, placeholders were not saved.');
            }
            settings = (Map<String, Object>) parsed;
        }
        List<String> ids = new List<String>();
        Set<String> seen = new Set<String>();
        for (Object raw : placeholderIds == null ? new List<Object>() : placeholderIds) {
            String id = raw == null ? null : String.valueOf(raw).trim();
            if (String.isNotBlank(id) && seen.add(id)) {
                ids.add(id);
            }
        }
        settings.put('placeholderIds', ids);
        return JSON.serialize(settings);
    }

    @TestVisible
    private static List<String> readPlaceholderIds(String settingsJson) {
        List<String> ids = new List<String>();
        if (String.isBlank(settingsJson)) {
            return ids;
        }
        try {
            Object parsed = JSON.deserializeUntyped(settingsJson);
            if (parsed instanceof Map<String, Object>) {
                Object stored = ((Map<String, Object>) parsed).get('placeholderIds');
                if (stored instanceof List<Object>) {
                    for (Object raw : (List<Object>) stored) {
                        if (raw != null && String.isNotBlank(String.valueOf(raw))) {
                            ids.add(String.valueOf(raw));
                        }
                    }
                }
            }
        } catch (Exception ignored) {
            // Settings that are not JSON simply carry no placeholders.
        }
        return ids;
    }

    /** Placeholders of a master message: the first variant that has any decides, all variants share them. */
    @AuraEnabled(cacheable=false)
    public static List<String> getMessagePlaceholderIds(List<Id> messageIds) {
        if (messageIds == null || messageIds.isEmpty()) {
            return new List<String>();
        }
        Map<Id, CC_Message_Metadata__c> byId = new Map<Id, CC_Message_Metadata__c>([
            SELECT Id, Message_Settings_JSON__c FROM CC_Message_Metadata__c WHERE Id IN :messageIds
        ]);
        for (Id messageId : messageIds) {
            CC_Message_Metadata__c rec = byId.get(messageId);
            List<String> ids = readPlaceholderIds(rec == null ? null : rec.Message_Settings_JSON__c);
            if (!ids.isEmpty()) {
                return ids;
            }
        }
        return new List<String>();
    }

    public class TemplateChangePreview {
        @AuraEnabled public Boolean compatible = true;
        @AuraEnabled public Integer changedCount = 0;
        @AuraEnabled public List<String> issues = new List<String>();
    }

    /** Master template a change resolves to: the Business Template's own source template, or the chosen one. */
    private static Id resolveTargetTemplate(Id sourceTemplateId, Id businessTemplateId) {
        if (businessTemplateId != null) {
            List<CC_Message_Metadata__c> rows = [
                SELECT Id, Is_Business_Template__c, Source_Template__c
                FROM CC_Message_Metadata__c WHERE Id = :businessTemplateId LIMIT 1
            ];
            if (rows.isEmpty() || !CcBusinessTemplate.isBusinessTemplate(rows[0])) {
                throw CcBusinessTemplate.error('The selected Business Template was not found.');
            }
            if (rows[0].Source_Template__c == null) {
                throw CcBusinessTemplate.error('The selected Business Template has no source template.');
            }
            Id templateId = resolveActiveTemplateId(String.valueOf(rows[0].Source_Template__c));
            if (templateId == null) {
                throw CcBusinessTemplate.error('The source template of this Business Template is no longer Active.');
            }
            return templateId;
        }
        Id templateId = resolveActiveTemplateId(sourceTemplateId == null ? null : String.valueOf(sourceTemplateId));
        if (templateId == null) {
            throw CcBusinessTemplate.error('Select an active source template for this channel.');
        }
        return templateId;
    }

    /** Messages whose source template or Business Template link would actually change. */
    private static Set<Id> messagesNeedingTemplateChange(Set<Id> messageIds, Id targetTemplateId, Id businessTemplateId) {
        Set<Id> changing = new Set<Id>();
        for (CC_Message_Metadata__c msg : [
            SELECT Id, Source_Template__c, Business_Template__c FROM CC_Message_Metadata__c WHERE Id IN :messageIds
        ]) {
            if (msg.Source_Template__c != targetTemplateId || msg.Business_Template__c != businessTemplateId) {
                changing.add(msg.Id);
            }
        }
        return changing;
    }

    /** Read-only check of what moving the messages to another template would break; nothing is changed. */
    @AuraEnabled(cacheable=false)
    public static TemplateChangePreview previewTemplateChange(List<Id> messageIds, Id sourceTemplateId, Id businessTemplateId) {
        TemplateChangePreview preview = new TemplateChangePreview();
        if (messageIds == null || messageIds.isEmpty()) {
            return preview;
        }
        Id targetTemplateId = resolveTargetTemplate(sourceTemplateId, businessTemplateId);
        Set<Id> requested = new Set<Id>(messageIds);
        requested.remove(null);
        Set<Id> changing = messagesNeedingTemplateChange(requested, targetTemplateId, businessTemplateId);
        preview.changedCount = changing.size();
        if (changing.isEmpty()) {
            return preview;
        }
        assertCanAssignSourceTemplate(changing);
        Set<String> issues = new Set<String>();
        for (CcMessageLifecycleService.TemplateCompatibility result
            : CcMessageLifecycleService.checkTemplateChanges(changing, targetTemplateId).values()) {
            issues.addAll(result.issues);
        }
        preview.issues = new List<String>(issues);
        preview.issues.sort();
        preview.compatible = preview.issues.isEmpty();
        return preview;
    }

    /**
     * Assigns one active Channel Template (directly or through a Business Template) to many message variants.
     * Live variants are rejected. With allowUnsupported the change is applied even when the new template does not
     * support some blocks: those blocks stay in the message data and are not rendered.
     */
    @AuraEnabled(cacheable=false)
    public static Integer updateMessageSourceTemplates(
        List<Id> messageIds, Id sourceTemplateId, Id businessTemplateId, Boolean allowUnsupported
    ) {
        if (messageIds == null || messageIds.isEmpty()) {
            throw CcBusinessTemplate.error('Select at least one message variant.');
        }
        Id templateId = resolveTargetTemplate(sourceTemplateId, businessTemplateId);

        Set<Id> uniqueIds = new Set<Id>(messageIds);
        uniqueIds.remove(null);
        if (uniqueIds.isEmpty()) {
            throw CcBusinessTemplate.error('Select at least one message variant.');
        }
        assertCanAssignSourceTemplate(uniqueIds);
        CcMessageLifecycleService.changeSourceTemplates(uniqueIds, templateId, businessTemplateId, allowUnsupported == true);
        return uniqueIds.size();
    }

    @TestVisible
    private static void assertCanAssignSourceTemplate(Set<Id> messageIds) {
        if (messageIds == null || messageIds.isEmpty()) {
            return;
        }
        for (CC_Message_Metadata__c msg : [
            SELECT Id, Status__c
            FROM CC_Message_Metadata__c
            WHERE Id IN :messageIds
        ]) {
            if (CcMessageLifecycleService.isLive(msg.Status__c)) {
                throw CcBusinessTemplate.error(
                    'Cannot change source template for Live variants. ' +
                    'Set the variant to Inactive first, change the template, then validate and publish again.'
                );
            }
        }
    }

    private static Id resolveActiveTemplateId(String sourceTemplateId) {
        if (String.isBlank(sourceTemplateId)) {
            return null;
        }
        List<Channel_Template__c> templates = [
            SELECT Id
            FROM Channel_Template__c
            WHERE Id = :sourceTemplateId
            AND Status__c = 'Active'
            LIMIT 1
        ];
        return templates.isEmpty() ? null : templates[0].Id;
    }

    /**
     * Persists manual display weight for a single variant (0–100 → Display_Probability_Manual__c).
     */
    @AuraEnabled(cacheable=false)
    public static void saveVariantDisplayWeight(Id recordId, Decimal weightPercent) {
        if (recordId == null) {
            throw new AuraHandledException('Variant Id is required.');
        }
        if (weightPercent == null) {
            throw new AuraHandledException('Weight is required.');
        }
        if (weightPercent < 0 || weightPercent > 100) {
            throw new AuraHandledException('Weight must be between 0 and 100.');
        }
        Decimal manual = (weightPercent / 100).setScale(4, System.RoundingMode.HALF_UP);
        CopyCockpitModificationService.updateMetadata(new CC_Message_Metadata__c(
            Id = recordId,
            Display_Probability_Manual__c = manual
        ));
    }

    /**
     * Taken variant numbers + shared language for a master stem within a channel type.
     */
    @AuraEnabled(cacheable=false)
    public static Map<String, Object> getStemVariantInfo(String nameStem, String channelType) {
        Map<String, Object> info = new Map<String, Object>{
            'variants' => new List<Decimal>(),
            'language' => null
        };
        if (String.isBlank(nameStem) || String.isBlank(channelType)) {
            return info;
        }
        List<CC_Message_Metadata__c> rows = queryByStem(nameStem.trim(), channelType);
        List<Decimal> variants = new List<Decimal>();
        String language = null;
        for (CC_Message_Metadata__c r : rows) {
            Decimal v = resolveVariantNumber(r, nameStem.trim());
            if (v != null) variants.add(v);
            if (language == null && String.isNotBlank(r.Language__c)) {
                language = r.Language__c;
            }
        }
        variants.sort();
        info.put('variants', variants);
        info.put('language', language);
        return info;
    }

    /**
     * Taken variant numbers for a master stem (PREFIX_Locale_MessageName) within a channel type.
     * Locale is CountryCode-LanguageCode (e.g. PL-EN).
     * Matches stem_N rows (and legacy rows whose Name equals the stem).
     */
    @AuraEnabled(cacheable=false)
    public static List<Decimal> getExistingVariants(String nameStem, String channelType) {
        Map<String, Object> info = getStemVariantInfo(nameStem, channelType);
        return (List<Decimal>) info.get('variants');
    }

    @AuraEnabled(cacheable=false)
    public static CC_Message_Metadata__c getMessageById(Id recordId) {
        return [
            SELECT Id, Name, Is_Business_Template__c,
                   Channel__c, Channel_Type__c,
                   Status__c,
                   Subject__c, Body__c,
                   Version__c,
                   Language__c,
                   Valid_From__c, Valid_To__c,
                   Offer__c, Offer__r.Name,
                   Product_Family__c, Product_Family__r.Name,
                   Campaign__c, Campaign__r.Name,
                   Source_Template__c, Source_Template__r.Name, Source_Template__r.Definition_JSON__c,
                   Canvas_Blocks_JSON__c,
                   MCE_Last_Modified_By__c, MCE_Updated_At__c,
                   LastModifiedBy__c, LastModifiedAt__c, UpdatedAt__c,
                   CreatedDate, LastModifiedDate
            FROM CC_Message_Metadata__c
            WHERE Id = :recordId
            LIMIT 1
        ];
    }

    @AuraEnabled
    public static Id createMessage(String messageJson) {
        try {
            Map<String, Object> data = (Map<String, Object>) JSON.deserializeUntyped(messageJson);
            String fullName = ((String) data.get('messageName'));
            if (String.isBlank(fullName)) {
                throw new AuraHandledException('Message name is required.');
            }
            fullName = fullName.trim();

            Decimal version = data.get('version') != null
                ? Decimal.valueOf(String.valueOf(data.get('version')))
                : 1;
            if (version == null || version < 1) version = 1;

            String stem = stripVariantSuffix(fullName);
            if (String.isBlank(stem)) {
                throw new AuraHandledException(
                    'Invalid message name. Expected ChannelPrefix-Locale-MessageName-Variant.'
                );
            }
            String composed = appendVariantSuffix(stem, version);

            String channelType = (String) data.get('channelType');
            List<CC_Message_Metadata__c> existing = queryByStem(stem, channelType);
            Set<Decimal> taken = new Set<Decimal>();
            String masterLanguage = null;
            for (CC_Message_Metadata__c r : existing) {
                Decimal v = resolveVariantNumber(r, stem);
                if (v != null) taken.add(v);
                if (masterLanguage == null && String.isNotBlank(r.Language__c)) {
                    masterLanguage = r.Language__c;
                }
            }
            if (taken.contains(version)) {
                throw new AuraHandledException(
                    'Variant ' + String.valueOf(version.intValue())
                    + ' already exists for this Message Name and Locale.'
                );
            }

            CC_Message_Metadata__c rec = new CC_Message_Metadata__c();
            rec.Name            = composed;
            rec.Version__c      = version;
            rec.Message_Variant__c = String.valueOf(version.intValue());
            // Language is master-scoped — new variants inherit existing master's language.
            rec.Language__c     = masterLanguage != null ? masterLanguage : (String) data.get('language');
            rec.Channel__c      = (String) data.get('channelName');
            rec.Channel_Type__c = channelType;
            if (String.isNotBlank((String) data.get('sourceTemplateId'))) {
                rec.Source_Template__c = (Id) data.get('sourceTemplateId');
            }
            rec.Status__c       = 'Draft';
            if (data.get('offerId') != null && String.isNotBlank((String) data.get('offerId'))) {
                rec.Offer__c = (Id) data.get('offerId');
            }
            if (data.get('productFamilyId') != null && String.isNotBlank((String) data.get('productFamilyId'))) {
                rec.Product_Family__c = (Id) data.get('productFamilyId');
            }
            if (data.get('messageSubtype') != null) {
                rec.Subject__c = (String) data.get('messageSubtype');
            }
            CC_Message_Metadata__c preset = null;
            if (data.get('businessTemplateId') != null && String.isNotBlank(String.valueOf(data.get('businessTemplateId')))) {
                preset = loadBusinessTemplate(Id.valueOf(String.valueOf(data.get('businessTemplateId'))), channelType);
                if (rec.Source_Template__c == null) rec.Source_Template__c = preset.Source_Template__c;
                if (rec.Offer__c == null) rec.Offer__c = preset.Offer__c;
                if (rec.Product_Family__c == null) rec.Product_Family__c = preset.Product_Family__c;
                if (String.isBlank(rec.Subject__c)) rec.Subject__c = preset.Subject__c;
                rec.Body__c = preset.Body__c;
                rec.Message_Settings_JSON__c = preset.Message_Settings_JSON__c;
                rec.Business_Template__c = preset.Id;
            }
            if (data.get('placeholders') instanceof List<Object>) {
                List<Object> chosenPlaceholders = (List<Object>) data.get('placeholders');
                if (!chosenPlaceholders.isEmpty()) {
                    rec.Message_Settings_JSON__c = withPlaceholderIds(rec.Message_Settings_JSON__c, chosenPlaceholders);
                }
            }
            String nameStem = (String) data.get('nameStem');
            rec.MessageName__c = String.isNotBlank(nameStem) ? nameStem.trim() : stem;
            rec.Message_Type__c = channelType;
            rec.MessageVariant__c = version;
            String variantGuid = generateMessageVariantGuid();
            rec.MessageVariantId__c = variantGuid;
            rec.Message_Variant_Id__c = variantGuid;
            CopyCockpitModificationService.insertMetadata(rec);
            if (preset != null) {
                applyBusinessTemplateContent(preset, rec);
            }
            return rec.Id;
        } catch (AuraHandledException e) {
            throw e;
        } catch (Exception e) {
            throw new AuraHandledException('Create failed: ' + e.getMessage());
        }
    }

    private static CC_Message_Metadata__c loadBusinessTemplate(Id templateId, String channelType) {
        List<CC_Message_Metadata__c> rows = [
            SELECT Id, Is_Business_Template__c, Channel_Type__c, Subject__c, Body__c, Source_Template__c, Offer__c,
                   Product_Family__c, Message_Settings_JSON__c
            FROM CC_Message_Metadata__c
            WHERE Id = :templateId
            LIMIT 1
        ];
        if (rows.isEmpty() || !CcBusinessTemplate.isBusinessTemplate(rows[0])) {
            throw new AuraHandledException('The selected Business Template was not found.');
        }
        if (String.isNotBlank(channelType) && rows[0].Channel_Type__c != channelType) {
            throw new AuraHandledException('The selected Business Template belongs to another channel type.');
        }
        return rows[0];
    }

    /** Copies the template content into the new message and keeps the settings chosen for the new message. */
    private static void applyBusinessTemplateContent(CC_Message_Metadata__c preset, CC_Message_Metadata__c created) {
        CcMessageLifecycleService.copyCurrentContent(preset.Id, created.Id);
        CC_Message_Metadata__c keep = new CC_Message_Metadata__c(
            Id = created.Id,
            Message_Settings_JSON__c = created.Message_Settings_JSON__c,
            Source_Template__c = created.Source_Template__c
        );
        CopyCockpitModificationService.updateMetadata(keep);
    }

    @AuraEnabled
    public static void saveMessageEditor(Id recordId, String status, String canvasJson) {
        if (recordId == null) {
            throw new AuraHandledException('Message is required.');
        }
        CC_Message_Metadata__c rec = [
            SELECT Id FROM CC_Message_Metadata__c WHERE Id = :recordId LIMIT 1
        ];
        if (String.isNotBlank(status)) {
            rec.Status__c = status;
        }
        rec.Canvas_Blocks_JSON__c = canvasJson;
        if (String.isNotBlank(canvasJson)) {
            try {
                List<Object> blocks = (List<Object>) JSON.deserializeUntyped(canvasJson);
                rec.Block_Count__c = blocks == null ? 0 : blocks.size();
            } catch (Exception ignored) {
                // Keep existing block count when canvas JSON is not a list.
            }
        }
        CopyCockpitModificationService.updateMetadata(rec);
    }

    /** Status changes follow CcMessageLifecycleService rules (validation before Ready / Live). */
    @AuraEnabled
    public static void updateMessageStatus(Id recordId, String status) {
        if (recordId == null) {
            throw new AuraHandledException('Message variant is required.');
        }
        CcMessageLifecycleService.changeStatus(recordId, status);
    }

    @TestVisible
    private static void assertAllowedStatusTransition(String fromStatus, String toStatus) {
        CcMessageLifecycleService.assertTransition(fromStatus, toStatus);
    }

    @AuraEnabled
    public static Id cloneMessage(Id sourceId, Decimal newVersion, String masterStem) {
        try {
            if (newVersion == null || newVersion < 1) {
                throw new AuraHandledException('A valid variant number is required.');
            }
            CC_Message_Metadata__c src = [
                SELECT Name, MessageName__c, Channel__c, Channel_Type__c,
                       Subject__c, Body__c, Language__c,
                       Source_Template__c, Canvas_Blocks_JSON__c,
                       Offer__c, Product_Family__c, Campaign__c,
                       Valid_From__c, Valid_To__c, Version__c,
                       Message_Variant__c, MessageVariant__c
                FROM CC_Message_Metadata__c
                WHERE Id = :sourceId
                LIMIT 1
            ];
            String stem = resolveMasterStem(src, masterStem);
            List<CC_Message_Metadata__c> existing = queryByStem(stem, src.Channel_Type__c);
            for (CC_Message_Metadata__c r : existing) {
                Decimal v = resolveVariantNumber(r, stem);
                if (v == newVersion) {
                    throw new AuraHandledException(
                        'Variant ' + String.valueOf(newVersion.intValue()) + ' already exists for this message.'
                    );
                }
            }

            CC_Message_Metadata__c copy = src.clone(false, false, false, false);
            copy.Version__c = newVersion;
            copy.Name = appendVariantSuffix(stem, newVersion);
            copy.Message_Variant__c = String.valueOf(newVersion.intValue());
            copy.MessageVariant__c = newVersion;
            copy.Status__c  = 'Draft';
            String variantGuid = generateMessageVariantGuid();
            copy.Message_Variant_Id__c = variantGuid;
            copy.MessageVariantId__c = variantGuid;
            String masterMessageName = src.MessageName__c;
            for (CC_Message_Metadata__c sibling : existing) {
                if (String.isNotBlank(sibling.MessageName__c)) {
                    masterMessageName = sibling.MessageName__c;
                    break;
                }
            }
            if (String.isBlank(masterMessageName)) {
                masterMessageName = stem;
            }
            copy.MessageName__c = masterMessageName;
            copy.CurrentMessageVariantVersionId__c = null;
            copy.Current_Message_Variant_Version_Id__c = null;
            copy.Draft_Version_Id__c = null;
            CopyCockpitModificationService.insertMetadata(copy);
            CcMessageLifecycleService.copyCurrentContent(sourceId, copy.Id);
            return copy.Id;
        } catch (AuraHandledException e) {
            throw e;
        } catch (Exception e) {
            throw new AuraHandledException('Clone failed: ' + e.getMessage());
        }
    }

    /**
     * Update master-level naming parts + language for every variant under oldStem.
     * Locale / Message Name changes rewrite each variant Name as newStem_VariantNumber.
     * Locale is CountryCode-LanguageCode. Channel prefix and variant numbers are preserved.
     */
    @AuraEnabled
    public static void updateMessageMaster(
        String oldStem,
        String countryCode,
        String messageNamePart,
        String language,
        String channelType
    ) {
        if (String.isBlank(oldStem) || String.isBlank(channelType)) {
            throw new AuraHandledException('Invalid master update parameters.');
        }
        String cc = countryCode == null ? '' : countryCode.trim().toUpperCase();
        String lang = language == null ? '' : language.trim().toUpperCase();
        String mn = messageNamePart == null ? '' : messageNamePart.trim();
        if (String.isBlank(cc) || String.isBlank(lang) || String.isBlank(mn)) {
            throw new AuraHandledException('Country Code, Language, and Message Name are required.');
        }

        String oldTrim = oldStem.trim();
        ParsedName oldParsed = parseMasterStem(oldTrim);
        String prefix = String.isNotBlank(oldParsed.prefix) ? oldParsed.prefix : oldTrim.split('_')[0];
        if (String.isBlank(prefix)) {
            prefix = oldTrim.split('-')[0];
        }
        String localeToken = cc.toLowerCase() + '-' + lang.toUpperCase();
        String newStem = composeMasterStem(prefix, localeToken, mn);

        List<CC_Message_Metadata__c> rows = queryByStem(oldTrim, channelType);
        if (rows.isEmpty()) {
            throw new AuraHandledException('No message variants found for this master.');
        }

        if (!newStem.equalsIgnoreCase(oldTrim)) {
            List<CC_Message_Metadata__c> collisions = queryByStem(newStem, channelType);
            if (!collisions.isEmpty()) {
                throw new AuraHandledException(
                    'A message with locale "' + localeToken + '" and Message Name "' + mn
                    + '" already exists on this channel.'
                );
            }
        }

        for (CC_Message_Metadata__c r : rows) {
            Decimal v = resolveVariantNumber(r, oldTrim);
            if (v == null) v = 1;
            r.Name = appendVariantSuffix(newStem, v);
            r.MessageName__c = newStem;
            r.Version__c = v;
            r.Message_Variant__c = String.valueOf(v.intValue());
            r.MessageVariant__c = v;
            r.Language__c = lang;
        }
        try {
            CopyCockpitModificationService.updateMetadata(rows);
        } catch (DmlException e) {
            throw new AuraHandledException('Update failed: ' + e.getDmlMessage(0));
        }
    }

    /** @deprecated Prefer updateMessageMaster — kept for older clients. */
    @AuraEnabled
    public static void renameMessageGroup(String oldName, String newName, String channelType) {
        ParsedName parsedNew = parseName(newName);
        String stemOld = stripVariantSuffix(oldName);
        if (String.isBlank(stemOld)) stemOld = oldName;
        String cc = parsedNew.countryCode;
        String lang = parsedNew.language;
        String mn = parsedNew.messageName;
        if (String.isBlank(cc) || String.isBlank(mn)) {
            // Treat newName as a full stem PREFIX_Locale_MessageName
            ParsedName stemParts = parseName(stripVariantSuffix(newName));
            cc = stemParts.countryCode;
            lang = stemParts.language;
            mn = stemParts.messageName;
        }
        updateMessageMaster(stemOld, cc, mn, lang, channelType);
    }

    /**
     * Deletes Copy Center variants and their CC_Message_Blocks_All__c rows.
     */
    @AuraEnabled
    public static Integer deleteMessageVariants(List<Id> metadataIds) {
        if (metadataIds == null || metadataIds.isEmpty()) {
            throw new AuraHandledException('Select at least one message variant.');
        }
        Set<Id> idSet = new Set<Id>();
        for (Id metadataId : metadataIds) {
            if (metadataId != null) {
                idSet.add(metadataId);
            }
        }
        if (idSet.isEmpty()) {
            throw new AuraHandledException('Select at least one message variant.');
        }

        List<CC_Message_Metadata__c> rows = [
            SELECT Id, MessageVariantId__c, Message_Variant_Id__c,
                   MessageName__c, MessageVariant__c, Version__c, Is_Business_Template__c
            FROM CC_Message_Metadata__c
            WHERE Id IN :idSet
        ];
        if (rows.isEmpty()) {
            throw new AuraHandledException('Message variant(s) not found.');
        }

        List<String> mceVariantIds = new List<String>();
        List<CC_Message_Metadata__c> messageRows = new List<CC_Message_Metadata__c>();
        for (CC_Message_Metadata__c row : rows) {
            if (CcBusinessTemplate.isBusinessTemplate(row)) {
                continue;
            }
            messageRows.add(row);
            String variantKey = resolveExternalVariantId(row);
            if (String.isNotBlank(variantKey)) {
                mceVariantIds.add(variantKey);
            }
        }

        CcBusinessTemplate.assertDeletable(rows, idSet);
        CcMessageLifecycleService.assertDeletable(idSet);
        try {
            CcMessageLifecycleService.deleteRelatedRecords(idSet);
            deleteBlocksForMetadataRows(messageRows);
            delete rows;
        } catch (DmlException e) {
            throw new AuraHandledException('Delete failed: ' + e.getDmlMessage(0));
        }

        if (!mceVariantIds.isEmpty()) {
            MarketingCloudCopyDelete.enqueueVariantDeletes(mceVariantIds);
        }
        return rows.size();
    }

    /** Deletes every variant in a master message group for the given channel. */
    @AuraEnabled
    public static Integer deleteMasterMessageGroup(String masterStem, String channelType) {
        if (String.isBlank(masterStem)) {
            throw new AuraHandledException('Message name is required.');
        }
        if (String.isBlank(channelType)) {
            throw new AuraHandledException('Channel type is required.');
        }
        List<CC_Message_Metadata__c> rows = queryByStem(masterStem.trim(), channelType);
        if (rows.isEmpty()) {
            throw new AuraHandledException('No variants found for this message.');
        }
        List<Id> ids = new List<Id>();
        for (CC_Message_Metadata__c row : rows) {
            ids.add(row.Id);
        }
        return deleteMessageVariants(ids);
    }

    /** @deprecated Prefer deleteMessageVariants — kept for older clients. */
    @AuraEnabled
    public static void deleteMessage(Id recordId) {
        deleteMessageVariants(new List<Id>{ recordId });
    }

    private static void deleteBlocksForMetadataRows(List<CC_Message_Metadata__c> rows) {
        if (rows == null || rows.isEmpty()) {
            return;
        }
        Set<String> variantKeys = new Set<String>();
        Set<Decimal> variantNumbers = new Set<Decimal>();
        Set<String> messageNames = new Set<String>();

        for (CC_Message_Metadata__c row : rows) {
            String variantKey = resolveExternalVariantId(row);
            if (String.isNotBlank(variantKey)) {
                variantKeys.add(variantKey.trim());
            }
            Decimal variantNum = row.MessageVariant__c != null ? row.MessageVariant__c : row.Version__c;
            if (variantNum != null) {
                variantNumbers.add(variantNum);
            }
            if (String.isNotBlank(row.MessageName__c)) {
                messageNames.add(row.MessageName__c.trim());
            }
        }

        Set<Id> blockIds = new Set<Id>();
        if (!variantKeys.isEmpty()) {
            for (CC_Message_Blocks_All__c block : [
                SELECT Id
                FROM CC_Message_Blocks_All__c
                WHERE MessageVariantId__c IN :variantKeys
            ]) {
                blockIds.add(block.Id);
            }
        }
        if (!messageNames.isEmpty() && !variantNumbers.isEmpty()) {
            for (CC_Message_Blocks_All__c block : [
                SELECT Id
                FROM CC_Message_Blocks_All__c
                WHERE MessageName__c IN :messageNames
                  AND MessageVariant__c IN :variantNumbers
            ]) {
                blockIds.add(block.Id);
            }
        }
        if (blockIds.isEmpty()) {
            return;
        }
        delete [SELECT Id FROM CC_Message_Blocks_All__c WHERE Id IN :blockIds];
    }

    /** Primary key for CC_Message_Metadata rows in Marketing Cloud data extensions. */
    private static String generateMessageVariantGuid() {
        String hex = EncodingUtil.convertToHex(Crypto.generateAesKey(128)).toLowerCase();
        return hex.substring(0, 8) + '-'
            + hex.substring(8, 12) + '-'
            + hex.substring(12, 16) + '-'
            + hex.substring(16, 20) + '-'
            + hex.substring(20, 32);
    }

    private static String resolveExternalVariantId(CC_Message_Metadata__c row) {
        if (row == null) {
            return null;
        }
        if (String.isNotBlank(row.MessageVariantId__c)) {
            return row.MessageVariantId__c.trim();
        }
        if (String.isNotBlank(row.Message_Variant_Id__c)) {
            return row.Message_Variant_Id__c.trim();
        }
        return null;
    }

    // ── Naming helpers ────────────────────────────────────────────────────────

    private class ParsedName {
        public String prefix;
        public String locale;
        public String countryCode;
        public String language;
        public String messageName;
        public Decimal variant;
    }

    /** Locale token is CountryCode-LanguageCode. Legacy names may store CountryCode only. */
    private static void applyLocaleToken(ParsedName p, String token) {
        if (String.isBlank(token)) return;
        Integer dash = token.indexOf('-');
        if (dash > 0 && dash < token.length() - 1) {
            p.countryCode = token.substring(0, dash).toUpperCase();
            p.language = token.substring(dash + 1).toUpperCase();
            p.locale = p.countryCode + '-' + p.language;
        } else {
            p.countryCode = token.toUpperCase();
            p.locale = p.countryCode;
        }
    }

    /** Master stem without variant (hyphen convention: PREFIX-locale-MessageName). */
    private static String composeMasterStem(String prefix, String localeToken, String messageName) {
        if (String.isBlank(prefix) || String.isBlank(localeToken) || String.isBlank(messageName)) {
            return '';
        }
        return prefix.trim() + '-' + localeToken.trim() + '-' + messageName.trim();
    }

    private static ParsedName parseMasterStem(String stem) {
        ParsedName p = new ParsedName();
        if (String.isBlank(stem)) return p;
        String trimmed = stem.trim();
        if (trimmed.contains('-') && !trimmed.contains('_')) {
            List<String> parts = trimmed.split('-');
            if (parts.size() >= 4) {
                p.prefix = parts[0];
                applyLocaleToken(p, parts[1] + '-' + parts[2]);
                List<String> mnParts = new List<String>();
                for (Integer i = 3; i < parts.size(); i++) {
                    mnParts.add(parts[i]);
                }
                p.messageName = String.join(mnParts, '-');
                return p;
            }
        }
        return parseName(trimmed);
    }

    private static ParsedName parseName(String fullName) {
        ParsedName p = new ParsedName();
        if (String.isBlank(fullName)) return p;
        List<String> parts = fullName.split('_');
        if (parts.isEmpty()) return p;
        p.prefix = parts[0];
        if (parts.size() >= 2) applyLocaleToken(p, parts[1]);
        if (parts.size() >= 3) {
            String last = parts[parts.size() - 1];
            Boolean lastIsVariant = last.isNumeric() && parts.size() >= 4;
            if (lastIsVariant) {
                p.variant = Decimal.valueOf(last);
                List<String> mid = new List<String>();
                for (Integer i = 2; i < parts.size() - 1; i++) mid.add(parts[i]);
                p.messageName = String.join(mid, '_');
            } else {
                List<String> mid = new List<String>();
                for (Integer i = 2; i < parts.size(); i++) mid.add(parts[i]);
                p.messageName = String.join(mid, '_');
            }
        }
        return p;
    }

    private static String resolveMasterStem(CC_Message_Metadata__c src, String masterStem) {
        if (String.isNotBlank(masterStem)) {
            return masterStem.trim();
        }
        if (src == null) {
            return '';
        }
        if (String.isNotBlank(src.MessageName__c)) {
            return src.MessageName__c.trim();
        }
        String stem = stripVariantSuffix(src.Name);
        if (String.isNotBlank(stem) && !looksLikeExternalMessageId(stem)) {
            return stem;
        }
        return String.isNotBlank(stem) ? stem : src.Name;
    }

    private static Boolean looksLikeExternalMessageId(String value) {
        if (String.isBlank(value)) {
            return false;
        }
        String v = value.trim();
        if (v.length() == 36 && v.contains('-')) {
            return true;
        }
        if (v.length() == 32 && v.replaceAll('[0-9a-fA-F]', '').length() == 0) {
            return true;
        }
        return false;
    }

    private static String variantSeparatorForStem(String stem) {
        if (String.isBlank(stem)) return '_';
        return stem.contains('-') && !stem.contains('_') ? '-' : '_';
    }

    private static String appendVariantSuffix(String stem, Decimal version) {
        if (String.isBlank(stem) || version == null || version < 1) return stem;
        String sep = variantSeparatorForStem(stem);
        return stem + sep + String.valueOf(version.intValue());
    }

    private static String stripVariantSuffix(String fullName) {
        if (String.isBlank(fullName)) return fullName;
        String trimmed = fullName.trim();
        Integer lastHyphen = trimmed.lastIndexOf('-');
        if (lastHyphen > 0 && trimmed.contains('-') && !trimmed.contains('_')) {
            String suffix = trimmed.substring(lastHyphen + 1);
            if (suffix.isNumeric() && trimmed.indexOf('-') >= 0) {
                return trimmed.substring(0, lastHyphen);
            }
        }
        List<String> parts = trimmed.split('_');
        if (parts.size() < 4) return trimmed;
        String last = parts[parts.size() - 1];
        if (!last.isNumeric()) return trimmed;
        List<String> stemParts = new List<String>();
        for (Integer i = 0; i < parts.size() - 1; i++) stemParts.add(parts[i]);
        return String.join(stemParts, '_');
    }

    private static Decimal resolveVariantNumber(String fullName, Decimal versionField, String stem) {
        if (versionField != null) {
            return versionField;
        }
        if (String.isNotBlank(fullName) && String.isNotBlank(stem)) {
            String sep = variantSeparatorForStem(stem);
            if (fullName.startsWith(stem + sep)) {
                String suffix = fullName.substring(stem.length() + 1);
                if (suffix.isNumeric()) return Decimal.valueOf(suffix);
            }
        }
        ParsedName p = parseName(fullName);
        if (p.variant != null) return p.variant;
        return versionField;
    }

    private static Decimal resolveVariantNumber(CC_Message_Metadata__c row, String stem) {
        if (row == null) return null;
        if (String.isNotBlank(row.MessageName__c) && String.isNotBlank(stem)
            && row.MessageName__c.trim().equalsIgnoreCase(stem.trim())) {
            if (row.MessageVariant__c != null) return row.MessageVariant__c;
            if (row.Version__c != null) return row.Version__c;
        }
        return resolveVariantNumber(row.Name, row.Version__c, stem);
    }

    private static List<CC_Message_Metadata__c> queryByStem(String stem, String channelType) {
        if (String.isBlank(stem) || String.isBlank(channelType)) {
            return new List<CC_Message_Metadata__c>();
        }
        String sep = variantSeparatorForStem(stem);
        String likePattern = stem + sep + '%';
        String legacyLike = stem + '_%';
        List<CC_Message_Metadata__c> candidates = [
            SELECT Id, Name, Version__c, Language__c, MessageName__c, MessageVariant__c,
                   MessageVariantId__c, Message_Variant_Id__c
            FROM CC_Message_Metadata__c
            WHERE Channel_Type__c = :channelType
              AND Is_Business_Template__c = false
              AND (
                  MessageName__c = :stem
                  OR Name = :stem
                  OR Name LIKE :likePattern
                  OR Name LIKE :legacyLike
              )
            LIMIT 500
        ];
        List<CC_Message_Metadata__c> matched = new List<CC_Message_Metadata__c>();
        String stemTrim = stem.trim();
        for (CC_Message_Metadata__c r : candidates) {
            if (String.isNotBlank(r.MessageName__c) && r.MessageName__c.trim() == stemTrim) {
                matched.add(r);
                continue;
            }
            if (r.Name == stem) {
                matched.add(r);
                continue;
            }
            if (r.Name != null) {
                if (r.Name.startsWith(stem + sep)) {
                    String suffix = r.Name.substring(stem.length() + 1);
                    if (suffix.isNumeric()) matched.add(r);
                    continue;
                }
                if (r.Name.startsWith(stem + '_')) {
                    String suffix = r.Name.substring(stem.length() + 1);
                    if (suffix.isNumeric()) matched.add(r);
                }
            }
        }
        return matched;
    }

    /**
     * Published Copy Center variants for the campaign wizard (step 3).
     * Matches channel(s) from step 1 and product family name and/or offer from step 2.
     */
    @AuraEnabled(cacheable=false)
    public static List<CC_Message_Metadata__c> getPublishedVariantsForWizard(
        List<String> channelTypes,
        List<String> productFamilyNames,
        List<String> offerIds
    ) {
        List<String> channels = new List<String>();
        if (channelTypes != null) {
            for (String channelType : channelTypes) {
                if (String.isNotBlank(channelType)) {
                    channels.add(channelType.trim());
                }
            }
        }
        if (channels.isEmpty()) {
            return new List<CC_Message_Metadata__c>();
        }

        Set<String> familyNames = new Set<String>();
        if (productFamilyNames != null) {
            for (String familyName : productFamilyNames) {
                if (String.isNotBlank(familyName)) {
                    familyNames.add(familyName.trim());
                }
            }
        }

        Set<Id> offerIdSet = new Set<Id>();
        if (offerIds != null) {
            for (String offerId : offerIds) {
                if (String.isNotBlank(offerId)) {
                    offerIdSet.add((Id) offerId);
                }
            }
        }

        if (familyNames.isEmpty() && offerIdSet.isEmpty()) {
            return new List<CC_Message_Metadata__c>();
        }

        List<String> offeringFilters = new List<String>();
        if (!familyNames.isEmpty()) {
            offeringFilters.add('Product_Family__r.Name IN :familyNames');
        }
        if (!offerIdSet.isEmpty()) {
            offeringFilters.add('Offer__c IN :offerIdSet');
        }

        String offeringClause = String.join(offeringFilters, ' OR ');
        String soql =
            'SELECT Id, Name, Channel_Type__c, Status__c, Language__c,' +
            ' Offer__c, Offer__r.Name, Product_Family__c, Product_Family__r.Name,' +
            ' MessageName__c, MessageVariant__c, MessageType__c,' +
            ' Message_Variant_Id__c, Message_Variant__c, Message_Type__c, Version__c,' +
            ' Display_Probability__c, Display_Probability_Manual__c' +
            ' FROM CC_Message_Metadata__c' +
            ' WHERE Status__c IN (\'Live\', \'Published\')' +
            ' AND Channel_Type__c IN :channels' +
            ' AND (' + offeringClause + ')' +
            ' ORDER BY Name ASC, Version__c ASC NULLS LAST' +
            ' LIMIT 2000';

        return Database.query(soql);
    }

    // ── Version History ───────────────────────────────────────────────────────

    public class MessageVersion {
        @AuraEnabled public String   id;
        @AuraEnabled public String   name;
        @AuraEnabled public String   status;
        @AuraEnabled public String   triggerAction;
        @AuraEnabled public String   deploymentNote;
        @AuraEnabled public String   blocksJson;
        @AuraEnabled public DateTime createdDate;
        @AuraEnabled public String   createdByName;
    }

    /** Version snapshots of a message variant from CC_Message_History__c, newest first. */
    @AuraEnabled(cacheable=false)
    public static List<MessageVersion> getVersionsByMessageId(Id messageId) {
        List<MessageVersion> result = new List<MessageVersion>();
        if (messageId == null) return result;
        Map<String, MessageVersion> byVersion = new Map<String, MessageVersion>();
        Map<String, List<Object>> blocksByVersion = new Map<String, List<Object>>();
        for (CC_Message_History__c row : [
            SELECT MessageVariantVersionId__c, MessageVariantVersionNumber__c, Action__c, Commit_Comment__c,
                   ContentJson__c, ContentJsonPart2__c, CreatedDate, CreatedBy.Name
            FROM CC_Message_History__c
            WHERE Message_Metadata__c = :messageId
            ORDER BY MessageVariantVersionNumber__c DESC, ContentBlockOrder__c ASC
            LIMIT 2000
        ]) {
            String key = row.MessageVariantVersionId__c;
            if (!byVersion.containsKey(key)) {
                MessageVersion v = new MessageVersion();
                v.id = key;
                v.name = 'Version ' + (row.MessageVariantVersionNumber__c == null ? 1 : row.MessageVariantVersionNumber__c.intValue());
                v.status = row.Action__c;
                v.triggerAction = row.Action__c;
                v.deploymentNote = row.Commit_Comment__c;
                v.createdDate = row.CreatedDate;
                v.createdByName = row.CreatedBy?.Name;
                byVersion.put(key, v);
                blocksByVersion.put(key, new List<Object>());
                result.add(v);
            }
            String payload = CcMessageLifecycleService.mcePayload(CcMessageContentService.joinJson(row.ContentJson__c, row.ContentJsonPart2__c));
            try {
                blocksByVersion.get(key).add(JSON.deserializeUntyped(payload));
            } catch (Exception e) {
                blocksByVersion.get(key).add(payload);
            }
        }
        for (MessageVersion v : result) v.blocksJson = JSON.serialize(blocksByVersion.get(v.id));
        return result;
    }
}