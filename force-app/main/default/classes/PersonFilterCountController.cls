/**
 * Entry points for the Person tab of the Marketing Dictionary: preview and count the individuals that match the
 * filter of a Customer Type or Audience Type value on the Data360 DMO UnifiedIndividual__dlm.
 * Each value is counted in its own call so the tab fills in as results arrive and stays within governor limits.
 */
public with sharing class PersonFilterCountController {
    /** Validates the filter and returns the SQL that will be run (no query is executed). */
    @AuraEnabled
    public static String previewSql(String filterJson) {
        try {
            return Data360PersonFilterService.buildCountSql(filterJson);
        } catch (Exception e) {
            throw auraError(e);
        }
    }

    @AuraEnabled
    public static Long getFilterCount(String filterJson) {
        try {
            return Data360PersonFilterService.count(filterJson);
        } catch (Exception e) {
            throw auraError(e);
        }
    }

    /** All individuals in the DMO, used to show each value as a share of the total. */
    @AuraEnabled
    public static Long getTotalCount() {
        try {
            return Data360PersonFilterService.totalCount();
        } catch (Exception e) {
            throw auraError(e);
        }
    }

    /** Counts the filter of one Customer Type or Audience Type value and stores the result on the record. */
    @AuraEnabled
    public static Long getFilterCountAndStore(Id recordId) {
        try {
            List<Marketing_Dictionary__c> rows = [
                SELECT Id, Data360_Filter_JSON__c
                FROM Marketing_Dictionary__c
                WHERE Id = :recordId
                LIMIT 1
            ];
            if (rows.isEmpty() || String.isBlank(rows[0].Data360_Filter_JSON__c)) {
                throw new Data360PersonFilterService.FilterException('No filter is defined.');
            }
            Long result = Data360PersonFilterService.count(rows[0].Data360_Filter_JSON__c);
            update new Marketing_Dictionary__c(
                Id = recordId,
                Data360_Last_Count__c = result,
                Data360_Count_Refreshed_On__c = System.now()
            );
            return result;
        } catch (Exception e) {
            throw auraError(e);
        }
    }

    /** Counts all individuals and stores the result in the Data360 Total Count org default. */
    @AuraEnabled
    public static Long getTotalCountAndStore() {
        try {
            Long result = Data360PersonFilterService.totalCount();
            Data360_Total_Count__c holder = Data360_Total_Count__c.getOrgDefaults();
            if (holder == null || holder.Id == null) {
                holder = new Data360_Total_Count__c(SetupOwnerId = UserInfo.getOrganizationId());
            }
            holder.Total__c = result;
            holder.Refreshed_On__c = System.now();
            upsert holder;
            return result;
        } catch (Exception e) {
            throw auraError(e);
        }
    }

    /** Validates a Channel Consent definition and returns the SQL that will be run (no query is executed). */
    @AuraEnabled
    public static String previewConsentSql(
        String individualFilterJson,
        String relatedDmo,
        String relatedJoinJson,
        String relatedFilterJson
    ) {
        try {
            return Data360PersonFilterService.buildConsentCountSql(
                individualFilterJson,
                relatedDmo,
                relatedJoinJson,
                relatedFilterJson
            );
        } catch (Exception e) {
            throw auraError(e);
        }
    }

    /** Counts unified individuals matching a Channel Consent definition. */
    @AuraEnabled
    public static Long countConsentDefinition(
        String individualFilterJson,
        String relatedDmo,
        String relatedJoinJson,
        String relatedFilterJson
    ) {
        try {
            return Data360PersonFilterService.countConsent(
                individualFilterJson,
                relatedDmo,
                relatedJoinJson,
                relatedFilterJson
            );
        } catch (Exception e) {
            throw auraError(e);
        }
    }

    /** The last stored total, so the Person tab can show it before any Data360 call. */
    @AuraEnabled
    public static Map<String, Object> getStoredTotal() {
        Data360_Total_Count__c holder = Data360_Total_Count__c.getOrgDefaults();
        return new Map<String, Object>{
            'total' => holder == null ? null : holder.Total__c,
            'refreshedOn' => holder == null ? null : holder.Refreshed_On__c
        };
    }

    private static AuraHandledException auraError(Exception e) {
        AuraHandledException result = new AuraHandledException(e.getMessage());
        result.setMessage(e.getMessage());
        return result;
    }
}
