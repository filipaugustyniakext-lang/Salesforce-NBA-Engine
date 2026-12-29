trigger ScoringModelDefinitionScoringTrigger on Marketing_Dictionary__c (before insert, before update) {
    CampaignScoringService.validateModelDefinitions(Trigger.new, Trigger.oldMap);
}
