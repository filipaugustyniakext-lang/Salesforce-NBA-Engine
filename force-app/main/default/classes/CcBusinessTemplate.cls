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
}
