/**
 * Maintains Campaign Scoring State (the current apriori score) and Campaign Scoring History (versioned snapshots)
 * with one record per Product Family + Topic pair.
 *
 * Apriori scores are published when a campaign with an a-priori score is activated (CampaignScoringPublishTrigger).
 * Each time the score of a pair changes, the pair gets a new History version. Unchanged input never creates a version.
 */
public with sharing class CampaignScoringService {
    public static final String STATUS_ACTIVE = 'Active';

    private static final Decimal MIN_SCORE = 0;
    private static final Decimal MAX_SCORE = 1000;
    private static final Integer NAME_MAX_LENGTH = 80;
    private static final String MANUAL_DELETE_MESSAGE =
        'Campaign Scoring State and History rows are maintained by the system and cannot be deleted one by one. '
        + 'Use the Delete All Scoring Records button to remove them.';

    /** Fields that State and History both carry as the "current picture" of a pair. */
    private static final List<String> PICTURE_FIELDS = new List<String>{
        'Apriori_Score__c', 'Apriori_Status__c', 'Apriori_Status_Description__c', 'Apriori_Live_Since__c',
        'Apriori_Last_Modified_By__c', 'Last_Modified_By_Campaign__c', 'Last_Modified_By_Campaign_Name__c'
    };

    /** Set only by the bulk delete paths (Delete All Scoring Records). Manual deletes are blocked otherwise. */
    public static Boolean maintenanceDeleteInProgress = false;

    public class AprioriContextResult {
        @AuraEnabled public Decimal suggestedScore;
        @AuraEnabled public Boolean hasExistingState;
        @AuraEnabled public Boolean hasMixedScores;
        @AuraEnabled public String sourceCampaignName;
        @AuraEnabled public Id sourceCampaignId;
        @AuraEnabled public Datetime liveSince;
    }

    /** What activating a campaign with a given score would do to the live apriori score of its pairs. */
    public class AprioriPublishCheck {
        @AuraEnabled public Boolean hasLiveScore = false;
        @AuraEnabled public Boolean hasMixedScores = false;
        @AuraEnabled public Boolean differs = false;
        @AuraEnabled public Decimal liveScore;
        @AuraEnabled public String sourceCampaignName;
        @AuraEnabled public Id sourceCampaignId;
        @AuraEnabled public Datetime liveSince;
    }

    /** The new apriori score for one pair. */
    private class AprioriInput {
        Id productFamilyId;
        Id topicId;
        Decimal aprioriScore;
        Id campaignId;
        String campaignName;
        Id activatedBy;

        String key() {
            return buildScoringKey(productFamilyId, topicId);
        }
    }

    @AuraEnabled(cacheable=true)
    public static AprioriContextResult getAprioriContext(Id topicId, List<Id> productFamilyIds) {
        return loadAprioriContext(topicId, productFamilyIds);
    }

    private static AprioriContextResult loadAprioriContext(Id topicId, List<Id> productFamilyIds) {
        AprioriContextResult result = new AprioriContextResult();
        result.suggestedScore = null;
        result.hasExistingState = false;
        result.hasMixedScores = false;

        if (topicId == null || productFamilyIds == null || productFamilyIds.isEmpty()) {
            return result;
        }
        Set<Id> pfIds = new Set<Id>();
        for (Id pfId : productFamilyIds) {
            if (pfId != null) {
                pfIds.add(pfId);
            }
        }
        if (pfIds.isEmpty()) {
            return result;
        }

        List<Campaign_Scoring_State__c> states = queryLiveAprioriStates(topicId, pfIds);
        if (states.isEmpty()) {
            return result;
        }

        result.hasExistingState = true;
        Decimal firstScore = states[0].Apriori_Score__c;
        result.suggestedScore = firstScore;
        result.sourceCampaignName = states[0].Last_Modified_By_Campaign_Name__c;
        result.sourceCampaignId = states[0].Last_Modified_By_Campaign__c;
        result.liveSince = states[0].Apriori_Live_Since__c;
        for (Campaign_Scoring_State__c state : states) {
            if (state.Apriori_Score__c != firstScore) {
                result.hasMixedScores = true;
                result.suggestedScore = null;
                result.sourceCampaignName = null;
                result.sourceCampaignId = null;
                result.liveSince = null;
                break;
            }
        }
        return result;
    }

    /**
     * Not cacheable on purpose: the wizard calls this right before activating, so it must see the live score as it is
     * now, not as it was when the wizard opened.
     */
    @AuraEnabled
    public static AprioriPublishCheck checkAprioriBeforePublish(Id topicId, List<Id> productFamilyIds, Decimal score) {
        AprioriPublishCheck check = new AprioriPublishCheck();
        AprioriContextResult live = loadAprioriContext(topicId, productFamilyIds);
        check.hasLiveScore = live.hasExistingState;
        check.hasMixedScores = live.hasMixedScores;
        check.liveScore = live.suggestedScore;
        check.sourceCampaignName = live.sourceCampaignName;
        check.sourceCampaignId = live.sourceCampaignId;
        check.liveSince = live.liveSince;
        check.differs = live.hasExistingState && (live.hasMixedScores || live.suggestedScore != score);
        return check;
    }

    private static List<Campaign_Scoring_State__c> queryLiveAprioriStates(Id topicId, Set<Id> pfIds) {
        return [
            SELECT Apriori_Score__c, Last_Modified_By_Campaign_Name__c, Last_Modified_By_Campaign__c, Apriori_Live_Since__c
            FROM Campaign_Scoring_State__c
            WHERE Topic_Dict__c = :topicId
            AND Product_Family_Dict__c IN :pfIds
            AND Apriori_Score__c != NULL
            ORDER BY Apriori_Live_Since__c DESC NULLS LAST
        ];
    }

    /**
     * Trigger entry point. An active campaign publishes its a-priori score when it is created active, when it becomes
     * active, and when it is saved with a different score, Topic, Product Family or scoring method. A save that changes
     * none of these publishes nothing, and an unchanged score never creates a History version.
     */
    public static void handleCampaignChanges(List<Campaign> newRows, Map<Id, Campaign> oldById) {
        List<Campaign> toPublish = new List<Campaign>();
        for (Campaign camp : newRows) {
            if (camp.IsActive != true) {
                continue;
            }
            Campaign previous = oldById == null ? null : oldById.get(camp.Id);
            if (previous == null
                || previous.IsActive != true
                || previous.Overall_Score__c != camp.Overall_Score__c
                || previous.Topic_Dict__c != camp.Topic_Dict__c
                || previous.Product_Family_Ids__c != camp.Product_Family_Ids__c
                || previous.Scoring_Method__c != camp.Scoring_Method__c) {
                toPublish.add(camp);
            }
        }
        if (!toPublish.isEmpty()) {
            publishAprioriForCampaigns(toPublish);
        }
    }

    /**
     * Before-trigger rules for Scoring Model definitions: one Product Family per definition, and only one Active
     * definition per Product Family + Topic. Checked when a definition is created, activated, or has its Topic or
     * Product Family changed; unrelated edits are not blocked by legacy data.
     */
    public static void validateModelDefinitions(List<Marketing_Dictionary__c> newRows, Map<Id, Marketing_Dictionary__c> oldById) {
        List<Marketing_Dictionary__c> candidates = new List<Marketing_Dictionary__c>();
        Set<Id> topicIds = new Set<Id>();
        Set<Id> candidateIds = new Set<Id>();
        for (Marketing_Dictionary__c definition : newRows) {
            if (definition.Dictionary_Sub_Type__c != 'Scoring Model' || definition.Offering_Type__c != 'Product Family') {
                continue;
            }
            Marketing_Dictionary__c previous = oldById == null ? null : oldById.get(definition.Id);
            Boolean offeringChanged = previous == null
                || previous.Product_Family__c != definition.Product_Family__c
                || previous.Offering_Type__c != definition.Offering_Type__c;
            List<Id> productFamilies = parseIds(definition.Product_Family__c);
            if (offeringChanged && productFamilies.size() > 1) {
                definition.addError('A model definition covers exactly one Product Family.');
                continue;
            }
            if (definition.Is_Active__c != true || definition.Assigned_Topic_Dict__c == null || productFamilies.isEmpty()) {
                continue;
            }
            Boolean relevant = offeringChanged
                || previous.Is_Active__c != true
                || previous.Assigned_Topic_Dict__c != definition.Assigned_Topic_Dict__c;
            if (relevant) {
                candidates.add(definition);
                topicIds.add(definition.Assigned_Topic_Dict__c);
                if (definition.Id != null) {
                    candidateIds.add(definition.Id);
                }
            }
        }
        if (candidates.isEmpty()) {
            return;
        }

        Map<String, Marketing_Dictionary__c> activeByKey = new Map<String, Marketing_Dictionary__c>();
        for (Marketing_Dictionary__c existing : [
            SELECT Id, Name, Model_Id__c, Assigned_Topic_Dict__c, Product_Family__c
            FROM Marketing_Dictionary__c
            WHERE Dictionary_Sub_Type__c = 'Scoring Model'
            AND Is_Active__c = true
            AND Offering_Type__c = 'Product Family'
            AND Assigned_Topic_Dict__c IN :topicIds
            AND Id NOT IN :candidateIds
        ]) {
            for (Id pfId : parseIds(existing.Product_Family__c)) {
                activeByKey.put(buildScoringKey(pfId, existing.Assigned_Topic_Dict__c), existing);
            }
        }
        for (Marketing_Dictionary__c definition : candidates) {
            String key = buildScoringKey(parseIds(definition.Product_Family__c)[0], definition.Assigned_Topic_Dict__c);
            Marketing_Dictionary__c owner = activeByKey.get(key);
            if (owner != null) {
                definition.addError(
                    'Model "' + owner.Name + '" (Model ID ' + owner.Model_Id__c + ') is already active for this Product Family and Topic. '
                    + 'Only one active Model Definition can cover a Product Family and Topic.'
                );
            } else {
                activeByKey.put(key, definition);
            }
        }
    }

    /**
     * Publishes the a-priori score of every given campaign that is a-priori scored and has a valid score,
     * a Topic, and at least one Product Family. Campaigns are expected to be activated by the caller.
     */
    public static void publishAprioriForCampaigns(List<Campaign> campaigns) {
        Map<String, AprioriInput> inputs = new Map<String, AprioriInput>();
        for (Campaign camp : campaigns) {
            if (camp.Scoring_Method__c != 'A-priori'
                || camp.Topic_Dict__c == null
                || camp.Overall_Score__c == null
                || camp.Overall_Score__c < MIN_SCORE
                || camp.Overall_Score__c > MAX_SCORE) {
                continue;
            }
            for (Id pfId : parseIds(camp.Product_Family_Ids__c)) {
                AprioriInput input = new AprioriInput();
                input.productFamilyId = pfId;
                input.topicId = camp.Topic_Dict__c;
                input.aprioriScore = camp.Overall_Score__c.setScale(0);
                input.campaignId = camp.Id;
                input.campaignName = camp.Name;
                input.activatedBy = UserInfo.getUserId();
                inputs.put(input.key(), input);
            }
        }
        if (!inputs.isEmpty()) {
            publish(inputs);
        }
    }

    private static void publish(Map<String, AprioriInput> inputs) {
        Set<String> keys = inputs.keySet();

        Map<String, Campaign_Scoring_State__c> statesByKey = new Map<String, Campaign_Scoring_State__c>();
        for (Campaign_Scoring_State__c state : [
            SELECT Id, Scoring_Key__c, Score_Id__c
            FROM Campaign_Scoring_State__c
            WHERE Scoring_Key__c IN :keys
        ]) {
            statesByKey.put(state.Scoring_Key__c, state);
        }

        Map<String, List<Campaign_Scoring_History__c>> openHistoryByKey = loadOpenHistory(keys);

        List<String> changedKeys = new List<String>();
        for (String key : keys) {
            List<Campaign_Scoring_History__c> openRows = openHistoryByKey.get(key);
            Boolean hasPicture = statesByKey.containsKey(key) && openRows != null && openRows.size() == 1;
            if (!hasPicture || !aprioriMatches(openRows[0], inputs.get(key))) {
                changedKeys.add(key);
            }
        }
        if (changedKeys.isEmpty()) {
            return;
        }

        Datetime now = System.now();
        Set<Id> dictionaryIds = new Set<Id>();
        for (String key : changedKeys) {
            dictionaryIds.add(inputs.get(key).productFamilyId);
            dictionaryIds.add(inputs.get(key).topicId);
        }
        Map<Id, String> names = loadDictionaryNames(dictionaryIds);
        Decimal nextScoreId = loadMaxScoreId();

        List<Campaign_Scoring_State__c> statesToUpsert = new List<Campaign_Scoring_State__c>();
        for (String key : changedKeys) {
            AprioriInput input = inputs.get(key);
            Campaign_Scoring_State__c state = new Campaign_Scoring_State__c();
            state.Scoring_Key__c = key;
            state.Name = buildScoringName(input.productFamilyId, input.topicId, names);
            state.Product_Family_Dict__c = input.productFamilyId;
            state.Topic_Dict__c = input.topicId;
            Campaign_Scoring_State__c existing = statesByKey.get(key);
            if (existing == null || existing.Score_Id__c == null) {
                nextScoreId += 1;
                state.Score_Id__c = nextScoreId;
            }
            applyApriori(state, input, now);
            statesToUpsert.add(state);
        }
        upsert statesToUpsert Campaign_Scoring_State__c.Fields.Scoring_Key__c;

        writeSnapshots(changedKeys, openHistoryByKey, names, now);
    }

    /** Closes the open History version of each pair and writes the next one from the pair's current State row. */
    private static void writeSnapshots(
        List<String> keys,
        Map<String, List<Campaign_Scoring_History__c>> openHistoryByKey,
        Map<Id, String> names,
        Datetime now
    ) {
        Map<String, Campaign_Scoring_State__c> currentByKey = reloadStates(keys);
        Map<String, Decimal> lastVersionByKey = loadLastVersions(keys);

        List<Campaign_Scoring_History__c> toClose = new List<Campaign_Scoring_History__c>();
        List<Campaign_Scoring_History__c> toInsert = new List<Campaign_Scoring_History__c>();
        for (String key : keys) {
            Campaign_Scoring_State__c state = currentByKey.get(key);
            List<Campaign_Scoring_History__c> openRows = openHistoryByKey.get(key);
            if (openRows != null) {
                for (Campaign_Scoring_History__c hist : openRows) {
                    toClose.add(new Campaign_Scoring_History__c(Id = hist.Id, End_Date_Time__c = now));
                }
            }

            Decimal version = lastVersionByKey.containsKey(key) ? lastVersionByKey.get(key) + 1 : 1;
            Campaign_Scoring_History__c snapshot = new Campaign_Scoring_History__c();
            for (String field : PICTURE_FIELDS) {
                snapshot.put(field, state.get(field));
            }
            snapshot.Scoring_Key__c = key;
            snapshot.Score_Id__c = state.Score_Id__c;
            snapshot.Product_Family_Dict__c = state.Product_Family_Dict__c;
            snapshot.Topic_Dict__c = state.Topic_Dict__c;
            snapshot.Scoring_State__c = state.Id;
            snapshot.Name = buildHistoryName(state.Product_Family_Dict__c, state.Topic_Dict__c, names, version);
            snapshot.Version_Number__c = version;
            snapshot.Start_Date_Time__c = now;
            snapshot.End_Date_Time__c = null;
            toInsert.add(snapshot);
        }
        if (!toClose.isEmpty()) {
            update toClose;
        }
        insert toInsert;
    }

    private static void applyApriori(Campaign_Scoring_State__c state, AprioriInput input, Datetime now) {
        state.Apriori_Score__c = input.aprioriScore;
        state.Apriori_Status__c = STATUS_ACTIVE;
        state.Apriori_Status_Description__c = null;
        state.Apriori_Live_Since__c = now;
        state.Apriori_Last_Modified_By__c = input.activatedBy;
        state.Last_Modified_By_Campaign__c = input.campaignId;
        state.Last_Modified_By_Campaign_Name__c = input.campaignName;
    }

    private static Boolean aprioriMatches(Campaign_Scoring_History__c current, AprioriInput input) {
        return current.Apriori_Status__c == STATUS_ACTIVE && current.Apriori_Score__c == input.aprioriScore;
    }

    private static Map<String, List<Campaign_Scoring_History__c>> loadOpenHistory(Set<String> keys) {
        Map<String, List<Campaign_Scoring_History__c>> byKey = new Map<String, List<Campaign_Scoring_History__c>>();
        for (Campaign_Scoring_History__c hist : [
            SELECT Id, Scoring_Key__c, Apriori_Score__c, Apriori_Status__c
            FROM Campaign_Scoring_History__c
            WHERE Scoring_Key__c IN :keys
            AND End_Date_Time__c = NULL
        ]) {
            if (!byKey.containsKey(hist.Scoring_Key__c)) {
                byKey.put(hist.Scoring_Key__c, new List<Campaign_Scoring_History__c>());
            }
            byKey.get(hist.Scoring_Key__c).add(hist);
        }
        return byKey;
    }

    private static Map<String, Campaign_Scoring_State__c> reloadStates(List<String> keys) {
        Map<String, Campaign_Scoring_State__c> byKey = new Map<String, Campaign_Scoring_State__c>();
        for (Campaign_Scoring_State__c state : [
            SELECT Id, Scoring_Key__c, Score_Id__c, Product_Family_Dict__c, Topic_Dict__c,
                   Apriori_Score__c, Apriori_Status__c, Apriori_Status_Description__c, Apriori_Live_Since__c,
                   Apriori_Last_Modified_By__c, Last_Modified_By_Campaign__c, Last_Modified_By_Campaign_Name__c
            FROM Campaign_Scoring_State__c
            WHERE Scoring_Key__c IN :keys
        ]) {
            byKey.put(state.Scoring_Key__c, state);
        }
        return byKey;
    }

    private static Map<String, Decimal> loadLastVersions(List<String> keys) {
        Map<String, Decimal> byKey = new Map<String, Decimal>();
        for (AggregateResult agg : [
            SELECT Scoring_Key__c k, MAX(Version_Number__c) v
            FROM Campaign_Scoring_History__c
            WHERE Scoring_Key__c IN :keys
            GROUP BY Scoring_Key__c
        ]) {
            byKey.put((String) agg.get('k'), (Decimal) agg.get('v'));
        }
        return byKey;
    }

    private static Map<Id, String> loadDictionaryNames(Set<Id> ids) {
        Map<Id, String> names = new Map<Id, String>();
        for (Marketing_Dictionary__c rec : [SELECT Id, Name FROM Marketing_Dictionary__c WHERE Id IN :ids]) {
            names.put(rec.Id, rec.Name);
        }
        return names;
    }

    private static Decimal loadMaxScoreId() {
        AggregateResult agg = [SELECT MAX(Score_Id__c) m FROM Campaign_Scoring_State__c];
        Decimal maxValue = (Decimal) agg.get('m');
        return maxValue == null ? 0 : maxValue;
    }

    @TestVisible
    private static String buildScoringName(Id productFamilyId, Id topicId, Map<Id, String> names) {
        String pfName = names.get(productFamilyId);
        String topicName = names.get(topicId);
        String value = (pfName == null ? '' : pfName) + '_' + (topicName == null ? '' : topicName);
        return value.length() > NAME_MAX_LENGTH ? value.substring(0, NAME_MAX_LENGTH) : value;
    }

    /** The version suffix is always kept; the base name is shortened to make room for it. */
    @TestVisible
    private static String buildHistoryName(Id productFamilyId, Id topicId, Map<Id, String> names, Decimal version) {
        String suffix = '_' + String.valueOf(version.intValue());
        String base = buildScoringName(productFamilyId, topicId, names);
        Integer room = NAME_MAX_LENGTH - suffix.length();
        return (base.length() > room ? base.substring(0, room) : base) + suffix;
    }

    @TestVisible
    private static String buildScoringKey(Id productFamilyId, Id topicId) {
        return String.valueOf(productFamilyId) + '_' + String.valueOf(topicId);
    }

    /** Called from the before-delete triggers on State and History. */
    public static void blockManualDelete(List<SObject> rows) {
        if (maintenanceDeleteInProgress) {
            return;
        }
        for (SObject row : rows) {
            row.addError(MANUAL_DELETE_MESSAGE);
        }
    }

    private static List<Id> parseIds(String semicolonSeparated) {
        List<Id> ids = new List<Id>();
        if (String.isBlank(semicolonSeparated)) {
            return ids;
        }
        Set<Id> seen = new Set<Id>();
        for (String part : semicolonSeparated.split(';')) {
            String token = part == null ? '' : part.trim();
            if (token.length() != 15 && token.length() != 18) {
                continue;
            }
            try {
                Id parsed = (Id) token;
                if (seen.add(parsed)) {
                    ids.add(parsed);
                }
            } catch (Exception e) {
                continue;
            }
        }
        return ids;
    }
}