public class BannerDataGraphTransformer {

    private static final Integer DEFAULT_PLACEHOLDER_LIMIT = 5;
    private static final Integer STORY_PLACEHOLDER_LIMIT   = 7;
    private static final Integer MAX_STORY_CARDS           = 5;

    // =========================================================================
    // 1. KLASY WRAPPERÓW DANYCH WYJŚCIOWYCH (KONTRAKT API)
    // =========================================================================

    public class TargetPayload {
        public String externalCustomerId;
        public String externalRelationId;
        public String externalAppId;
        public Map<String, PlaceholderGroup> placeholders;

        public TargetPayload() {
            this.externalCustomerId = '';
            this.externalRelationId = '';
            this.externalAppId = '';
            
            this.placeholders = new Map<String, PlaceholderGroup>{
                'PH_HOME_MAIN'  => new PlaceholderGroup(DEFAULT_PLACEHOLDER_LIMIT),
                'PH_HOME_VAS'   => new PlaceholderGroup(DEFAULT_PLACEHOLDER_LIMIT),
                'PH_HOME_PHOTO' => new PlaceholderGroup(DEFAULT_PLACEHOLDER_LIMIT),
                'PH_HOME_STORY' => new PlaceholderGroup(STORY_PLACEHOLDER_LIMIT)
            };
        }
    }

    public class PlaceholderGroup {
        public GroupProperties properties = new GroupProperties();
        public List<ContentWrapper> content = new List<ContentWrapper>();

        public PlaceholderGroup() {}

        public PlaceholderGroup(Integer customLimit) {
            this.properties.itemLimit = customLimit;
        }
    }

    public class GroupProperties {
        public Boolean show = true;
        public Integer itemLimit = DEFAULT_PLACEHOLDER_LIMIT;
    }

    public class ContentWrapper {
        public Map<String, Object> contentData;
        public Map<String, Object> campaignData;

        public ContentWrapper(String bannerType) {
            this.contentData = BannerDataGraphTransformer.getInitialContentDataSchema(bannerType);
            this.campaignData = BannerDataGraphTransformer.getInitialCampaignDataSchema();
        }
    }

    /**
     * Wrapper sortujący rekordy Root DMO według kolejności zapisanej w Data Cloud.
     */
    private class OrderedMapWrapper implements Comparable {
        public Map<String, Object> dataMap;
        public Integer sortOrder;

        public OrderedMapWrapper(Map<String, Object> dataMap, List<String> orderFieldNames) {
            this.dataMap = dataMap;
            this.sortOrder = 999999;

            for (String fieldName : orderFieldNames) {
                Object val = getValueCaseInsensitive(dataMap, fieldName);
                if (val != null && String.isNotBlank(String.valueOf(val))) {
                    try {
                        this.sortOrder = Integer.valueOf(String.valueOf(val));
                        break;
                    } catch (Exception e) {}
                }
            }
        }

        public Integer compareTo(Object compareToObj) {
            OrderedMapWrapper other = (OrderedMapWrapper) compareToObj;
            if (this.sortOrder == other.sortOrder) return 0;
            return (this.sortOrder > other.sortOrder) ? 1 : -1;
        }
    }

    // =========================================================================
    // 2. GŁÓWNA LOGIKA TRANSFORMACJI DANYCH Z DATA CLOUD
    // =========================================================================

    public static String transformDataGraphList(List<String> sourceJsonList) {
        if (sourceJsonList == null || sourceJsonList.isEmpty()) {
            return '{}';
        }

        TargetPayload target = new TargetPayload();
        Set<String> processedCompositeIds = new Set<String>();
        Map<String, ContentWrapper> storyByTitleMap = new Map<String, ContentWrapper>();

        // KROK 1: Deserializacja i sortowanie rekordów Root DMO według kolejności
        List<OrderedMapWrapper> sortedRootRecords = new List<OrderedMapWrapper>();
        for (String sourceJson : sourceJsonList) {
            if (String.isBlank(sourceJson)) continue;

            Map<String, Object> parsedSource = (Map<String, Object>) JSON.deserializeUntyped(sourceJson);

            Object blobVal = getValueCaseInsensitive(parsedSource, 'json_blob__c');
            if (blobVal != null && blobVal instanceof String) {
                parsedSource = (Map<String, Object>) JSON.deserializeUntyped((String) blobVal);
            }

            sortedRootRecords.add(new OrderedMapWrapper(
                parsedSource,
                new List<String>{ 'order', 'sequence', 'priority', 'cardOrder' }
            ));
        }
        sortedRootRecords.sort();

        // KROK 2: Przetwarzanie posortowanych rekordów
        for (OrderedMapWrapper rootWrapper : sortedRootRecords) {
            Map<String, Object> source = rootWrapper.dataMap;

            if (String.isBlank(target.externalCustomerId)) {
                Object custId = getValueCaseInsensitive(source, 'externalCustomerID');
                if (custId != null) target.externalCustomerId = String.valueOf(custId);
            }
            if (String.isBlank(target.externalRelationId)) {
                Object relId = getValueCaseInsensitive(source, 'externalRelationId');
                if (relId != null) target.externalRelationId = String.valueOf(relId);
            }
            if (String.isBlank(target.externalAppId)) {
                Object appId = getValueCaseInsensitive(source, 'externalAppId');
                if (appId != null) target.externalAppId = String.valueOf(appId);
            }

            Object rawDLMObj = getValueCaseInsensitive(source, 'BannerPlaceholder__dlm');

            if (rawDLMObj != null && rawDLMObj instanceof List<Object>) {
                List<Object> rawDLMList = (List<Object>) rawDLMObj;

                for (Object rawItem : rawDLMList) {
                    Map<String, Object> item = (Map<String, Object>) rawItem;

                    String compositeId = (String) getValueCaseInsensitive(item, 'CompositeUniqueID');
                    Object variantIdObj = getValueCaseInsensitive(item, 'MessageVariantId');
                    if (variantIdObj == null) {
                        variantIdObj = getValueCaseInsensitive(item, 'KQ_MessageVariantId');
                    }
                    String dlmMessageVersionId = variantIdObj != null ? String.valueOf(variantIdObj) : '';

                    Map<String, Object> rawContentMap = extractContentMap(item);
                    List<String> placeholderIds = extractPlaceholderIds(rawContentMap);

                    String bannerType = 'mainBanner';
                    Object bannerTypeObj = getValueCaseInsensitive(rawContentMap, 'bannerType');
                    if (bannerTypeObj != null && String.isNotBlank(String.valueOf(bannerTypeObj))) {
                        bannerType = String.valueOf(bannerTypeObj);
                    }

                    Object storyMappingObj = getValueCaseInsensitive(item, 'BANNER_STORIES_MAPPING__dlm');
                    List<Object> storyMappings = extractMappingRecords(storyMappingObj);

                    Boolean isStoryRecord = !storyMappings.isEmpty()
                        || bannerType.equalsIgnoreCase('storyCard')
                        || placeholderIds.contains('PH_HOME_STORY')
                        || placeholderIds.contains('PH_STORY');

                    // ---------------------------------------------------------
                    // ŚCIEŻKA A: OBSŁUGA PH_HOME_STORY (BANNER_STORIES_MAPPING__dlm)
                    // ---------------------------------------------------------
                    if (isStoryRecord) {
                        if (storyMappings.isEmpty()) {
                            storyMappings.add(rawContentMap);
                        }

                        PlaceholderGroup storyGroup = target.placeholders.get('PH_HOME_STORY');
                        List<Object> extractedCardsToAdd = extractStoryCardsFromContentJson(rawContentMap);

                        for (Object mappingObj : storyMappings) {
                            Map<String, Object> mapping = (Map<String, Object>) mappingObj;

                            Object titleKeyObj = getValueCaseInsensitive(mapping, 'storyTitle');
                            if (titleKeyObj == null || String.isBlank(String.valueOf(titleKeyObj))) {
                                titleKeyObj = getValueCaseInsensitive(mapping, 'storyId');
                            }
                            String storyTitleKey = (titleKeyObj != null && String.isNotBlank(String.valueOf(titleKeyObj)))
                                ? String.valueOf(titleKeyObj).trim()
                                : 'DEFAULT_STORY';

                            String normalizedGroupKey = storyTitleKey.toLowerCase();

                            // Deduplikacja po StoryTitle + Card_Id_c__c / CompositeUniqueID__c
                            Object cardIdObj = getValueCaseInsensitive(mapping, 'Card_Id');
                            String cardUniqueToken = (cardIdObj != null && String.isNotBlank(String.valueOf(cardIdObj)))
                                ? String.valueOf(cardIdObj).trim()
                                : (String.isNotBlank(compositeId) ? compositeId : dlmMessageVersionId);

                            String dedupKey = normalizedGroupKey + '_' + cardUniqueToken;
                            if (String.isNotBlank(cardUniqueToken) && processedCompositeIds.contains(dedupKey)) {
                                continue;
                            }
                            if (String.isNotBlank(cardUniqueToken)) {
                                processedCompositeIds.add(dedupKey);
                            }

                            // 1. Pobierz istniejące Story lub utwórz nowe (twardy limit 7 kółek Story)
                            ContentWrapper storyWrapper = storyByTitleMap.get(normalizedGroupKey);
                            if (storyWrapper == null) {
                                if (storyGroup.content.size() >= storyGroup.properties.itemLimit) {
                                    continue;
                                }

                                storyWrapper = new ContentWrapper('storyBanner');
                                populateContentData(storyWrapper.contentData, mapping, 'storyBanner');
                                populateCampaignData(storyWrapper.campaignData, rawContentMap, dlmMessageVersionId);
                                populateCampaignData(storyWrapper.campaignData, mapping, dlmMessageVersionId);

                                storyByTitleMap.put(normalizedGroupKey, storyWrapper);
                                storyGroup.content.add(storyWrapper);
                            }

                            // 2. Dodaj rozpakowane karty do tablicy cards (twardy limit 5 kart)
                            Object existingCardsObj = storyWrapper.contentData.get('cards');
                            List<Object> cardsList = (existingCardsObj instanceof List<Object>)
                                ? (List<Object>) existingCardsObj
                                : new List<Object>();

                            for (Object singleCardObj : extractedCardsToAdd) {
                                if (cardsList.size() >= MAX_STORY_CARDS) {
                                    break;
                                }
                                Map<String, Object> singleCardRaw = (Map<String, Object>) singleCardObj;
                                cardsList.add(buildSingleStoryCard(singleCardRaw));
                            }
                            storyWrapper.contentData.put('cards', cardsList);
                        }
                        continue;
                    }

                    // ---------------------------------------------------------
                    // ŚCIEŻKA B: STANDARDOWE POJEDYNCZE BANERY
                    // ---------------------------------------------------------
                    if (String.isNotBlank(compositeId) && processedCompositeIds.contains(compositeId)) {
                        continue;
                    }
                    if (String.isNotBlank(compositeId)) {
                        processedCompositeIds.add(compositeId);
                    }

                    ContentWrapper contentWrapper = new ContentWrapper(bannerType);
                    populateContentData(contentWrapper.contentData, rawContentMap, bannerType);
                    populateCampaignData(contentWrapper.campaignData, rawContentMap, dlmMessageVersionId);

                    for (String pId : placeholderIds) {
                        if (!target.placeholders.containsKey(pId)) {
                            target.placeholders.put(pId, new PlaceholderGroup(DEFAULT_PLACEHOLDER_LIMIT));
                        }
                        PlaceholderGroup groupObj = target.placeholders.get(pId);
                        if (groupObj.content.size() < groupObj.properties.itemLimit) {
                            groupObj.content.add(contentWrapper);
                        }
                    }
                }
            }
        }

        return JSON.serialize(target);
    }

    public static String transformDataGraph(String sourceJson) {
        return transformDataGraphList(new List<String>{ sourceJson });
    }

    // =========================================================================
    // 3. METODY POMOCNICZE PARSOWANIA I DOPASOWYWANIA PÓL DATA CLOUD
    // =========================================================================

    private static List<Object> extractStoryCardsFromContentJson(Map<String, Object> rawContentMap) {
        List<Object> extractedCards = new List<Object>();
        if (rawContentMap == null) return extractedCards;

        Map<String, Object> targetContainer = rawContentMap;
        Object innerContentObj = getValueCaseInsensitive(rawContentMap, 'contentData');
        if (innerContentObj instanceof Map<String, Object>) {
            targetContainer = (Map<String, Object>) innerContentObj;
        }

        Object cardsObj = getValueCaseInsensitive(targetContainer, 'cards');
        if (cardsObj instanceof List<Object>) {
            List<Object> rawList = (List<Object>) cardsObj;
            for (Object cObj : rawList) {
                if (cObj instanceof Map<String, Object>) {
                    extractedCards.add(cObj);
                }
            }
        } else if (extractedCards.isEmpty() && targetContainer.containsKey('title')) {
            extractedCards.add(targetContainer);
        }

        return extractedCards;
    }

    private static List<Object> extractMappingRecords(Object mappingObj) {
        List<Object> result = new List<Object>();
        if (mappingObj == null) return result;

        if (mappingObj instanceof List<Object>) {
            List<Object> rawList = (List<Object>) mappingObj;
            for (Object entry : rawList) {
                if (entry instanceof Map<String, Object>) {
                    result.add(entry);
                }
            }
        } else if (mappingObj instanceof Map<String, Object>) {
            result.add(mappingObj);
        }
        return result;
    }

    private static Map<String, Object> extractContentMap(Map<String, Object> item) {
        Map<String, Object> rawContentMap = new Map<String, Object>();
        if (item == null) return rawContentMap;

        Object rawContentObj = getValueCaseInsensitive(item, 'contentData');

        if (rawContentObj instanceof Map<String, Object>) {
            rawContentMap = (Map<String, Object>) rawContentObj;
        } else if (rawContentObj instanceof String) {
            String rawStr = (String) rawContentObj;
            if (String.isNotBlank(rawStr)) {
                try {
                    Object parsed = JSON.deserializeUntyped(rawStr);
                    if (parsed instanceof Map<String, Object>) {
                        return (Map<String, Object>) parsed;
                    }
                } catch (Exception e) {}

                List<String> fixSuffixes = new List<String>{ '"}', '}', '"]}', '"}' };
                for (String suffix : fixSuffixes) {
                    try {
                        Object parsed = JSON.deserializeUntyped(rawStr + suffix);
                        if (parsed instanceof Map<String, Object>) {
                            return (Map<String, Object>) parsed;
                        }
                    } catch (Exception e) {}
                }

                rawContentMap = parseMalformedJsonViaRegex(rawStr);
            }
        }

        if (rawContentMap.isEmpty()) {
            rawContentMap = item;
        }

        return rawContentMap;
    }

    private static Map<String, Object> parseMalformedJsonViaRegex(String rawStr) {
        Map<String, Object> resultMap = new Map<String, Object>();
        if (String.isBlank(rawStr)) return resultMap;

        Pattern keyValPattern = Pattern.compile('"([^"]+)":\\s*(?:"([^"]*)"|(true|false|null|\\d+(?:\\.\\d+)?))');
        Matcher matcher = keyValPattern.matcher(rawStr);

        while (matcher.find()) {
            String key = matcher.group(1);
            String strVal = matcher.group(2);
            String boolOrNumVal = matcher.group(3);

            if (strVal != null) {
                resultMap.put(key, strVal);
            } else if (boolOrNumVal != null) {
                if (boolOrNumVal == 'true') resultMap.put(key, true);
                else if (boolOrNumVal == 'false') resultMap.put(key, false);
                else if (boolOrNumVal != 'null') resultMap.put(key, boolOrNumVal);
            }
        }
        return resultMap;
    }

    /**
     * Uniwersalne wyszukiwanie wartości po nazwie klucza:
     * 1. Dokładne dopasowanie (case-insensitive)
     * 2. Dopasowanie po odcięciu przyrostków Data Cloud (__c, _c__c)
     * 3. Dopasowanie po znormalizowaniu podkreślników (np. Story_Icon_URL_Light_c__c -> storyIconURLlight)
     */
    private static Object getValueCaseInsensitive(Map<String, Object> sourceMap, String targetKey) {
        if (sourceMap == null || String.isBlank(targetKey)) return null;
        if (sourceMap.containsKey(targetKey)) {
            return sourceMap.get(targetKey);
        }

        String normalizedTarget = targetKey.replaceAll('(?i)(_c__c|__c)$', '').replace('_', '').toLowerCase();

        for (String key : sourceMap.keySet()) {
            if (key.equalsIgnoreCase(targetKey)) {
                return sourceMap.get(key);
            }
            String normalizedSourceKey = key.replaceAll('(?i)(_c__c|__c)$', '').replace('_', '').toLowerCase();
            if (normalizedSourceKey == normalizedTarget) {
                return sourceMap.get(key);
            }
        }
        return null;
    }

    private static List<String> extractPlaceholderIds(Map<String, Object> rawContentMap) {
        List<String> pIds = new List<String>();
        Object placeholdersObj = getValueCaseInsensitive(rawContentMap, 'placeholderIds');
        
        if (placeholdersObj instanceof List<Object>) {
            List<Object> pList = (List<Object>) placeholdersObj;
            for (Object pObj : pList) {
                if (pObj != null && String.isNotBlank(String.valueOf(pObj))) {
                    pIds.add(String.valueOf(pObj).trim());
                }
            }
        } else if (placeholdersObj instanceof String) {
            String strVal = (String) placeholdersObj;
            strVal = strVal.replace('[', '').replace(']', '').replace('"', '');
            
            if (strVal.contains(',')) {
                for (String s : strVal.split(',')) {
                    if (String.isNotBlank(s)) pIds.add(s.trim());
                }
            } else if (String.isNotBlank(strVal)) {
                pIds.add(strVal.trim());
            }
        }
        
        if (pIds.isEmpty()) {
            pIds.add('PH_HOME_MAIN'); 
        }
        
        return pIds;
    }

    // =========================================================================
    // 4. INICJALIZATORY SCHEMATÓW DANYCH (SZABLONY / BOILERPLATES)
    // =========================================================================

    public static Map<String, Object> getInitialCampaignDataSchema() {
        return new Map<String, Object>{
            'entryCampaignName' => '',
            'entryCampaignId'   => '',
            'offerName'         => '',
            'offerId'           => '',
            'entryScore'        => '',
            'messageVersionId'  => '',
            'timestamp'         => ''
        };
    }

    public static Map<String, Object> getInitialContentDataSchema(String bannerType) {
        Map<String, Object> schema = new Map<String, Object>();
        
        if (bannerType == 'mainBanner') {
            schema.put('title', '');
            schema.put('description', '');
            schema.put('imageURLLight', '');
            schema.put('imageURLDark', '');
            schema.put('legalLabel', '');
            schema.put('legalNote', '');
            schema.put('CTAPrimaryLabel', '');
            schema.put('CTAPrimaryURL', '');
            schema.put('CTAPrimaryIntent', '');
            schema.put('CTASecondaryLabel', '');
            schema.put('CTASecondaryURL', '');
            schema.put('CTASecondaryIntent', '');
            schema.put('showClose', true);
        } else if (bannerType == 'vasBanner') {
            schema.put('title_Expanded', '');
            schema.put('title_HalfLong', '');
            schema.put('title_HalfShort', '');
            schema.put('backgroundImageURL', '');
            schema.put('backgroundPositionX_Expanded', '');
            schema.put('backgroundPositionX_HalfLong', '');
            schema.put('backgroundPositionX_HalfShort', '');
            schema.put('backgroundPositionY_Expanded', '');
            schema.put('backgroundPositionY_HalfLong', '');
            schema.put('backgroundPositionY_HalfShort', '');
            schema.put('logoImage', '');
            schema.put('focusBorderColor', '');
            schema.put('CTAURL', '');
            schema.put('CTAIntent', '');
            schema.put('showClose', true);
        } else if (bannerType == 'photoBanner') {
            schema.put('title', '');
            schema.put('description', '');
            schema.put('backgroundImageURL', '');
            schema.put('legalLabel', '');
            schema.put('legalNote', '');
            schema.put('CTAPrimaryLabel', '');
            schema.put('CTAPrimaryURL', '');
            schema.put('CTAPrimaryIntent', '');
            schema.put('CTASecondaryLabel', '');
            schema.put('CTASecondaryURL', '');
            schema.put('CTASecondaryIntent', '');
            schema.put('showClose', true);
        } else if (bannerType == 'smallBanner') {
            schema.put('description', '');
            schema.put('imageURLLight', '');
            schema.put('imageURLDark', '');
            schema.put('CTAPrimaryURL', '');
            schema.put('CTAPrimaryIntent', '');
        } else if (bannerType == 'storyBanner' || bannerType == 'story' || bannerType == 'PH_HOME_STORY') {
            schema.put('storyTitle', '');
            schema.put('storyIconURLlight', '');
            schema.put('storyIconURLdark', '');
            schema.put('durationSec', 5);
            schema.put('cards', new List<Object>());
        }
        
        return schema;
    }

    public static Map<String, Object> getInitialStoryCardSchema() {
        return new Map<String, Object>{
            'template'           => 'contentPhoto',
            'backgroundImageURL' => '',
            'imageLayout'        => '',
            'imageURL1'          => '',
            'imageURL2'          => '',
            'tagLabel'           => '',
            'title'              => '',
            'subtitle'           => '',
            'descriptionLong'    => '',
            'descriptionShort'   => '',
            'CTAPrimaryLabel'    => '',
            'CTAPrimaryURL'      => '',
            'CTAPrimaryIntent'   => '',
            'altText'            => ''
        };
    }

    // =========================================================================
    // 5. MAPOWANIE PÓL, ALIASÓW ORAZ POJEDYNCZEJ KARTY STORY
    // =========================================================================

    private static void populateContentData(Map<String, Object> schema, Map<String, Object> source, String bannerType) {
        if (source == null || source.isEmpty()) return;

        // KROK 1: Dopasowanie nazw kluczy (w tym StoryTitle_c__c -> storyTitle, Story_Icon_URL_Light_c__c -> storyIconURLlight)
        for (String schemaKey : schema.keySet()) {
            if (schemaKey == 'cards' || schemaKey == 'durationSec') continue;

            Object val = getValueCaseInsensitive(source, schemaKey);
            if (val != null) {
                schema.put(schemaKey, val);
            }
        }

        // KROK 2: Aliasy dla standardowych banerów
        Object titleVal = getValueCaseInsensitive(source, 'title');
        if (titleVal != null && schema.containsKey('title_Expanded') && String.isBlank(String.valueOf(schema.get('title_Expanded')))) {
            schema.put('title_Expanded', titleVal);
        }

        Object legalNoteVal = getValueCaseInsensitive(source, 'legal_note');
        if (legalNoteVal != null && schema.containsKey('legalNote') && String.isBlank(String.valueOf(schema.get('legalNote')))) {
            schema.put('legalNote', legalNoteVal);
        }

        Object legalLabelVal = getValueCaseInsensitive(source, 'tertiaryLabel');
        if (legalLabelVal != null && schema.containsKey('legalLabel') && String.isBlank(String.valueOf(schema.get('legalLabel')))) {
            schema.put('legalLabel', legalLabelVal);
        }

        Object imgUrlVal = getValueCaseInsensitive(source, 'imageUrl');
        if (imgUrlVal != null) {
            if (schema.containsKey('imageURLLight') && String.isBlank(String.valueOf(schema.get('imageURLLight')))) {
                schema.put('imageURLLight', imgUrlVal);
            }
            if (schema.containsKey('backgroundImageURL') && String.isBlank(String.valueOf(schema.get('backgroundImageURL')))) {
                schema.put('backgroundImageURL', imgUrlVal);
            }
        }

        Object pLabel = getValueCaseInsensitive(source, 'primaryLabel');
        if (pLabel != null && schema.containsKey('CTAPrimaryLabel') && String.isBlank(String.valueOf(schema.get('CTAPrimaryLabel')))) {
            schema.put('CTAPrimaryLabel', pLabel);
        }

        Object pUrl = getValueCaseInsensitive(source, 'primaryUrl');
        if (pUrl != null) {
            if (schema.containsKey('CTAPrimaryURL') && String.isBlank(String.valueOf(schema.get('CTAPrimaryURL')))) {
                schema.put('CTAPrimaryURL', pUrl);
            }
            if (schema.containsKey('CTAURL') && String.isBlank(String.valueOf(schema.get('CTAURL')))) {
                schema.put('CTAURL', pUrl);
            }
        }

        Object pIntent = getValueCaseInsensitive(source, 'primaryIntent');
        if (pIntent != null) {
            if (schema.containsKey('CTAPrimaryIntent') && String.isBlank(String.valueOf(schema.get('CTAPrimaryIntent')))) {
                schema.put('CTAPrimaryIntent', pIntent);
            }
            if (schema.containsKey('CTAIntent') && String.isBlank(String.valueOf(schema.get('CTAIntent')))) {
                schema.put('CTAIntent', pIntent);
            }
        }

        Object sLabel = getValueCaseInsensitive(source, 'secondaryLabel');
        if (sLabel != null && schema.containsKey('CTASecondaryLabel') && String.isBlank(String.valueOf(schema.get('CTASecondaryLabel')))) {
            schema.put('CTASecondaryLabel', sLabel);
        }

        Object sUrl = getValueCaseInsensitive(source, 'secondaryUrl');
        if (sUrl != null && schema.containsKey('CTASecondaryURL') && String.isBlank(String.valueOf(schema.get('CTASecondaryURL')))) {
            schema.put('CTASecondaryURL', sUrl);
        }

        Object sIntent = getValueCaseInsensitive(source, 'secondaryIntent');
        if (sIntent != null && schema.containsKey('CTASecondaryIntent') && String.isBlank(String.valueOf(schema.get('CTASecondaryIntent')))) {
            schema.put('CTASecondaryIntent', sIntent);
        }

        Object showCloseVal = getValueCaseInsensitive(source, 'showClose');
        if (showCloseVal != null && schema.containsKey('showClose')) {
            schema.put('showClose', Boolean.valueOf(showCloseVal));
        }

        // KROK 3: Obsługa durationSec (w tym Story_Duration_c__c)
        if (schema.containsKey('durationSec')) {
            Object durVal = getValueCaseInsensitive(source, 'durationSec');
            if (durVal == null) {
                durVal = getValueCaseInsensitive(source, 'storyDuration');
            }
            if (durVal != null && String.isNotBlank(String.valueOf(durVal))) {
                try {
                    schema.put('durationSec', Integer.valueOf(String.valueOf(durVal)));
                } catch (Exception e) {
                    schema.put('durationSec', 5);
                }
            }
        }
    }

    private static Map<String, Object> buildSingleStoryCard(Map<String, Object> rawCard) {
        Map<String, Object> cardSchema = getInitialStoryCardSchema();
        if (rawCard == null) return cardSchema;

        for (String cardKey : cardSchema.keySet()) {
            Object val = getValueCaseInsensitive(rawCard, cardKey);
            if (val != null) {
                cardSchema.put(cardKey, val);
            }
        }

        Object pLabel = getValueCaseInsensitive(rawCard, 'primaryLabel');
        if (pLabel != null && String.isBlank(String.valueOf(cardSchema.get('CTAPrimaryLabel')))) {
            cardSchema.put('CTAPrimaryLabel', pLabel);
        }
        Object pUrl = getValueCaseInsensitive(rawCard, 'primaryUrl');
        if (pUrl != null && String.isBlank(String.valueOf(cardSchema.get('CTAPrimaryURL')))) {
            cardSchema.put('CTAPrimaryURL', pUrl);
        }
        Object pIntent = getValueCaseInsensitive(rawCard, 'primaryIntent');
        if (pIntent != null && String.isBlank(String.valueOf(cardSchema.get('CTAPrimaryIntent')))) {
            cardSchema.put('CTAPrimaryIntent', pIntent);
        }

        return cardSchema;
    }

    private static void populateCampaignData(Map<String, Object> schema, Map<String, Object> source, String dlmMessageVersionId) {
        if (source != null) {
            Object innerCampaignObj = getValueCaseInsensitive(source, 'campaignData');
            if (innerCampaignObj != null && innerCampaignObj instanceof Map<String, Object>) {
                Map<String, Object> innerCampaign = (Map<String, Object>) innerCampaignObj;
                for (String key : innerCampaign.keySet()) {
                    if (schema.containsKey(key) && String.isBlank(String.valueOf(schema.get(key)))) {
                        schema.put(key, getValueOrDefault(innerCampaign.get(key), ''));
                    }
                }
            }
        }
        
        if (String.isBlank((String) schema.get('messageVersionId'))) {
            schema.put('messageVersionId', getValueOrDefault(dlmMessageVersionId, ''));
        }
    }

    private static Object getValueOrDefault(Object val, Object defaultVal) {
        return val != null ? val : defaultVal;
    }
}