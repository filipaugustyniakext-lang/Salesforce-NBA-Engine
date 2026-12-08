/**
 * Business Templates are CC_Message_Metadata__c rows flagged with Is_Business_Template__c: a reusable preset saved
 * from a message variant. They have no lifecycle (always Draft), are never pushed to MCE or the mirror, and never take
 * part in message selection. Every other message row keeps the flag at false.
 */
public with sharing class CcBusinessTemplate {
    public static Boolean isBusinessTemplate(CC_Message_Metadata__c record) {
        return record != null && record.Is_Business_Template__c == true;
    }

    /** Message ids that belong to Business Templates. */
    public static Set<Id> filterBusinessTemplateIds(Set<Id> messageIds) {
        Set<Id> result = new Set<Id>();
        if (messageIds == null || messageIds.isEmpty()) {
            return result;
        }
        for (CC_Message_Metadata__c row : [
            SELECT Id FROM CC_Message_Metadata__c WHERE Id IN :messageIds AND Is_Business_Template__c = true
        ]) {
            result.add(row.Id);
        }
        return result;
    }

    /** Number of messages that use each Business Template as their source (Business_Template__c). */
    public static Map<Id, Integer> usageCounts(Set<Id> templateIds, Set<Id> excludedMessageIds) {
        Map<Id, Integer> counts = new Map<Id, Integer>();
        if (templateIds == null || templateIds.isEmpty()) {
            return counts;
        }
        for (Id templateId : templateIds) {
            counts.put(templateId, 0);
        }
        Set<Id> excluded = excludedMessageIds == null ? new Set<Id>() : excludedMessageIds;
        for (AggregateResult row : [
            SELECT Business_Template__c templateId, COUNT(Id) total
            FROM CC_Message_Metadata__c
            WHERE Business_Template__c IN :templateIds AND Id NOT IN :excluded
            GROUP BY Business_Template__c
        ]) {
            counts.put((Id) row.get('templateId'), (Integer) row.get('total'));
        }
        return counts;
    }

    /** A Business Template that is the source of at least one message cannot be deleted. */
    public static void assertDeletable(List<CC_Message_Metadata__c> rows, Set<Id> deletedIds) {
        Map<Id, CC_Message_Metadata__c> templates = new Map<Id, CC_Message_Metadata__c>();
        for (CC_Message_Metadata__c row : rows == null ? new List<CC_Message_Metadata__c>() : rows) {
            if (isBusinessTemplate(row)) {
                templates.put(row.Id, row);
            }
        }
        Map<Id, Integer> counts = usageCounts(templates.keySet(), deletedIds);
        List<String> blockers = new List<String>();
        for (Id templateId : templates.keySet()) {
            Integer used = counts.get(templateId);
            if (used != null && used > 0) {
                CC_Message_Metadata__c row = templates.get(templateId);
                String label = String.isNotBlank(row.MessageName__c) ? row.MessageName__c : row.Name;
                blockers.add('Business Template "' + label + '" is used as a source by ' + used + ' message'
                    + (used == 1 ? '' : 's') + ' and cannot be deleted.');
            }
        }
        if (!blockers.isEmpty()) {
            throw error(String.join(blockers, '\n'));
        }
    }

    /** Record-level guard for every delete path (list view, API, Apex): the same rule as assertDeletable. */
    public static void blockDeleteWhenInUse(List<CC_Message_Metadata__c> rows, Set<Id> deletedIds) {
        Map<Id, CC_Message_Metadata__c> templates = new Map<Id, CC_Message_Metadata__c>();
        for (CC_Message_Metadata__c row : rows) {
            if (isBusinessTemplate(row)) {
                templates.put(row.Id, row);
            }
        }
        Map<Id, Integer> counts = usageCounts(templates.keySet(), deletedIds);
        for (Id templateId : templates.keySet()) {
            Integer used = counts.get(templateId);
            if (used != null && used > 0) {
                templates.get(templateId).addError('This Business Template is used as a source by ' + used + ' message'
                    + (used == 1 ? '' : 's') + ' and cannot be deleted.');
            }
        }
    }

    public static AuraHandledException error(String message) {
        AuraHandledException result = new AuraHandledException(message);
        result.setMessage(message);
        return result;
    }
}
