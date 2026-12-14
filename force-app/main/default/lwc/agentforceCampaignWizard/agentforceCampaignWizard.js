import { LightningElement, api, track, wire } from 'lwc';
import { NavigationMixin } from 'lightning/navigation';
import { createRecord, updateRecord } from 'lightning/uiRecordApi';
import { getObjectInfo } from 'lightning/uiObjectInfoApi';
import { ShowToastEvent } from 'lightning/platformShowToastEvent';
import CAMPAIGN_OBJECT from '@salesforce/schema/Campaign';

// Backend Apex Controllers
import getChannelDictionaryRecords from '@salesforce/apex/MarketingDictionaryController.getChannelDictionaryRecords';
import getTopicDictionaryRecords from '@salesforce/apex/MarketingDictionaryController.getTopicDictionaryRecords';
import getProductFamilyDependencies from '@salesforce/apex/MarketingDictionaryController.getProductFamilyDependencies';
import getProductFamilyByRecordType from '@salesforce/apex/MarketingDictionaryController.getProductFamilyByRecordType';
import getProductFamilyCustomerTypes from '@salesforce/apex/MarketingDictionaryController.getProductFamilyCustomerTypes';
import getFamilyOfNeedsCustomerTypes from '@salesforce/apex/MarketingDictionaryController.getFamilyOfNeedsCustomerTypes';
import getProductOfferingCatalogue from '@salesforce/apex/MarketingDictionaryManagerController.getProductOfferingCatalogue';
import getOfferingDefinitionSettings from '@salesforce/apex/MarketingDictionaryManagerController.getOfferingDefinitionSettings';
import getCampaignById from '@salesforce/apex/MarketingDictionaryController.getCampaignById';
import healCampaignOfferingLabels from '@salesforce/apex/MarketingDictionaryController.healCampaignOfferingLabels';
import getMatchingOffers from '@salesforce/apex/MarketingDictionaryController.getMatchingOffers';
import getCampaignOffers from '@salesforce/apex/MarketingDictionaryController.getCampaignOffers';
import saveCampaignOffers from '@salesforce/apex/MarketingDictionaryController.saveCampaignOffers';
import getCampaignCopyVariants from '@salesforce/apex/MarketingDictionaryController.getCampaignCopyVariants';
import saveCampaignCopyVariants from '@salesforce/apex/MarketingDictionaryController.saveCampaignCopyVariants';
import getOfferSummaries from '@salesforce/apex/MarketingDictionaryController.getOfferSummaries';
import getPublishedVariantsForWizard from '@salesforce/apex/CopyCockpitController.getPublishedVariantsForWizard';
import getAprioriContext from '@salesforce/apex/CampaignScoringService.getAprioriContext';
import checkAprioriBeforePublish from '@salesforce/apex/CampaignScoringService.checkAprioriBeforePublish';
import { aprioriChangeAlertMessage, aprioriSharedStateHint, aprioriOverwriteMessage } from 'c/campaignAprioriCopy';
import { parseFullName } from 'c/copyMessageNaming';
import getCampaignTiers from '@salesforce/apex/MarketingDictionaryController.getCampaignTiers';
import getCampaignTypes from '@salesforce/apex/MarketingDictionaryController.getCampaignTypes';
import getActiveLocales from '@salesforce/apex/MarketingDictionaryController.getActiveLocales';
import getSalesforceLocales from '@salesforce/apex/SalesforceLocaleController.getSalesforceLocales';
import {
    buildLocaleLabelMap,
    isSalesforceLocaleCode,
    legacyCampaignLocaleTokens,
    localeDisplay
} from 'c/salesforceLocaleUtils';
import getCampaignRecords from '@salesforce/apex/MarketingDictionaryManagerController.getCampaignRecords';
import getExclusionOptions from '@salesforce/apex/CampaignExclusionController.getExclusionOptions';
import searchDataCloudExclusionObjects from '@salesforce/apex/CampaignExclusionController.searchDataCloudExclusionObjects';
import getExclusionRecordFieldOptions from '@salesforce/apex/CampaignExclusionController.getExclusionRecordFieldOptions';
import searchSuppressionCampaigns from '@salesforce/apex/MarketingDictionaryController.searchSuppressionCampaigns';
import searchSuppressionReports from '@salesforce/apex/MarketingDictionaryController.searchSuppressionReports';
import {
    parseSupportedCampaignTypes as parseTierCampaignTypes,
    buildTierAttrRows,
    buildTierExclusionChips,
    buildTierTypeChips,
    isTierExclusionEnabled
} from 'c/nbaTierConfig';
import { campaignGroupGate, NO_CAMPAIGN_GROUPS_MESSAGE } from 'c/campaignGroupRules';
import { cloneResetState, cloneBannerMessage, isActivationBlockedByClone, CLONE_ACTIVATION_NOTE } from 'c/campaignCloneRules';

const COPY_STATUS_BADGE_CLASS = {
    draft: 'slds-badge slds-theme_lightest',
    ready: 'slds-badge slds-theme_info',
    published: 'slds-badge slds-theme_success',
    archived: 'slds-badge slds-theme_shade'
};

function copyStatusBadgeClass(status) {
    return COPY_STATUS_BADGE_CLASS[(status || '').toLowerCase()] || 'slds-badge slds-theme_lightest';
}

function normalizeDictionaryLookupKey(value) {
    return String(value || '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

const BATCH_EVENTS_GROUP_KEY = 'batchevents';

const ACTIVATION_TYPE_TOKENS = {
    alwayson: 'AO',
    triggered: 'TR',
    oneoff: 'OO',
    emergency: 'EM'
};

/** Name segment from a dictionary label: words joined in PascalCase, letters, digits and hyphens only. */
function campaignNameToken(value) {
    return String(value || '')
        .trim()
        .split(/[\s_]+/)
        .filter(Boolean)
        .map(word => word.charAt(0).toUpperCase() + word.slice(1))
        .join('')
        .replace(/[^A-Za-z0-9-]/g, '');
}

/** Short activation type segment: known abbreviations, else the initials of the type name. */
function activationTypeToken(typeName) {
    const key = String(typeName || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    if (!key) return '';
    if (ACTIVATION_TYPE_TOKENS[key]) return ACTIVATION_TYPE_TOKENS[key];
    const words = String(typeName)
        .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
        .split(/[^A-Za-z0-9]+/)
        .filter(Boolean);
    return words.map(w => w.charAt(0).toUpperCase()).join('');
}

const EXCLUSION_SOURCE_OPTIONS = [
    { label: 'Salesforce Campaign', shortLabel: 'Campaigns', value: 'campaign', icon: 'standard:campaign' },
    { label: 'Salesforce Report', shortLabel: 'Reports', value: 'report', icon: 'standard:report' },
    { label: 'Data360 Segment', shortLabel: 'Segment', value: 'segment', icon: 'standard:segments' },
    { label: 'Data360 DMO', shortLabel: 'DMO', value: 'dmo', icon: 'standard:data_model' },
    { label: 'Data360 DLO', shortLabel: 'DLO', value: 'dlo', icon: 'standard:data_lake_objects' }
];

const EXCLUSION_SOURCE_KEYS = EXCLUSION_SOURCE_OPTIONS.map(o => o.value);

function emptyExclusionSelectedBySource() {
    return {
        campaign: [],
        report: [],
        segment: [],
        dmo: [],
        dlo: []
    };
}

function emptyExclusionCatalogs() {
    return {
        campaignOptions: [],
        reportOptions: [],
        segmentOptions: [],
        dmoOptions: [],
        dloOptions: []
    };
}

function exclusionMappingKey(source, recordId) {
    return `${source}:${recordId}`;
}

function isExclusionRowMappingComplete(campaignMemberKey, foreignKeyColumn) {
    return !!(String(campaignMemberKey || '').trim() && String(foreignKeyColumn || '').trim());
}

function newExclusionRow(overrides = {}) {
    const selectedCampaignIds = overrides.selectedCampaignIds
        ? [...overrides.selectedCampaignIds]
        : [];
    const selectedReportIds = overrides.selectedReportIds
        ? [...overrides.selectedReportIds]
        : [];
    const selectedSegmentIds = overrides.selectedSegmentIds
        ? [...overrides.selectedSegmentIds]
        : [];
    const selectedDmoIds = overrides.selectedDmoIds
        ? [...overrides.selectedDmoIds]
        : [];
    const selectedDloIds = overrides.selectedDloIds
        ? [...overrides.selectedDloIds]
        : [];
    return {
        id: `excl-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        source: '',
        value: '',
        display: '',
        searchTerm: '',
        lookupOptions: [],
        campaignOptions: [],
        selectedCampaignIds,
        campaignSearchTerm: '',
        campaignPickerOpen: false,
        reportOptions: [],
        selectedReportIds,
        reportSearchTerm: '',
        reportPickerOpen: false,
        segmentOptions: [],
        selectedSegmentIds,
        segmentSearchTerm: '',
        segmentPickerOpen: false,
        dmoOptions: [],
        selectedDmoIds,
        dmoSearchTerm: '',
        dmoPickerOpen: false,
        dloOptions: [],
        selectedDloIds,
        dloSearchTerm: '',
        dloPickerOpen: false,
        ...overrides,
        selectedCampaignIds,
        selectedReportIds,
        selectedSegmentIds,
        selectedDmoIds,
        selectedDloIds
    };
}

function mapReportOptionsFromApex(results) {
    return (results || []).map(r => ({
        id: r.id,
        name: r.name,
        format: r.format || ''
    }));
}

function reportDisplayLabel(r) {
    if (!r) return '';
    return r.format ? `${r.name} (${r.format})` : r.name;
}

function buildReportExclusionDisplay(selectedIds, reportOptions) {
    const options = reportOptions || [];
    const labels = (selectedIds || []).map(id => {
        const match = options.find(o => o.id === id);
        return match ? reportDisplayLabel(match) : id;
    });
    return labels.join('; ');
}

function mapSegmentOptionsFromApex(results) {
    return (results || []).map(s => ({
        id: s.id,
        name: s.name,
        status: s.status || ''
    }));
}

function mapDataCloudCatalogFromApex(results) {
    return (results || []).map(d => ({
        id: d.apiName,
        apiName: d.apiName,
        label: d.label || d.apiName
    }));
}

function segmentDisplayLabel(s) {
    if (!s) return '';
    return s.status ? `${s.name} (${s.status})` : s.name;
}

function dataCloudCatalogDisplayLabel(d) {
    if (!d) return '';
    return d.label && d.apiName && d.label !== d.apiName
        ? `${d.label} (${d.apiName})`
        : (d.label || d.apiName);
}

function buildSegmentExclusionDisplay(selectedIds, segmentOptions) {
    const options = segmentOptions || [];
    return (selectedIds || []).map(id => {
        const match = options.find(o => o.id === id);
        return match ? segmentDisplayLabel(match) : id;
    }).join('; ');
}

function buildDataCloudCatalogExclusionDisplay(selectedIds, catalogOptions) {
    const options = catalogOptions || [];
    return (selectedIds || []).map(id => {
        const match = options.find(o => o.id === id);
        return match ? dataCloudCatalogDisplayLabel(match) : id;
    }).join('; ');
}

function parseMultiExclusionValues(row) {
    if (Array.isArray(row.values) && row.values.length) {
        return row.values.map(v => String(v));
    }
    if (row.value) {
        return String(row.value).split(',').map(v => v.trim()).filter(Boolean);
    }
    return [];
}

function buildExclusionSourcePickerOptions(selectedSource) {
    return EXCLUSION_SOURCE_OPTIONS.map(opt => ({
        ...opt,
        btnClass: `slds-button exclusion-source-btn${selectedSource === opt.value ? ' exclusion-source-btn--selected' : ''}`
    }));
}

function campaignMetaLine(status, groupName) {
    const parts = [];
    if (status) parts.push(status);
    if (groupName) parts.push(groupName);
    return parts.join(' · ');
}

function mapCampaignOptionsFromApex(results) {
    return (results || []).map(r => ({
        id: r.id,
        name: r.name,
        status: r.status || '',
        groupId: r.groupId || '',
        groupName: r.groupName || '',
        groupKey: r.groupKey || ''
    }));
}

function campaignDisplayLabel(c) {
    if (!c) return '';
    const meta = campaignMetaLine(c.status, c.groupName);
    return meta ? `${c.name} (${meta})` : c.name;
}

function buildCampaignExclusionDisplay(selectedIds, campaignOptions) {
    const options = campaignOptions || [];
    const labels = (selectedIds || []).map(id => {
        const match = options.find(o => o.id === id);
        return match ? campaignDisplayLabel(match) : id;
    });
    return labels.join('; ');
}

function wizardMessageNameFromRow(row) {
    if (row.MessageName__c) {
        return String(row.MessageName__c).trim();
    }
    const parsed = parseFullName(row.Name);
    if (parsed.messageName) {
        return parsed.messageName;
    }
    return row.Name || '—';
}

function wizardMessageVariantFromRow(row) {
    if (row.MessageVariant__c != null && row.MessageVariant__c !== '') {
        return String(row.MessageVariant__c);
    }
    if (row.Message_Variant__c != null && row.Message_Variant__c !== '') {
        return String(row.Message_Variant__c);
    }
    if (row.Version__c != null) {
        return String(row.Version__c);
    }
    const parsed = parseFullName(row.Name);
    if (parsed.variant != null) {
        return String(parsed.variant);
    }
    return '—';
}

function wizardMessageTypeFromRow(row) {
    if (row.MessageType__c) {
        return String(row.MessageType__c).trim();
    }
    if (row.Message_Type__c) {
        return String(row.Message_Type__c).trim();
    }
    if (row.Channel_Type__c) {
        return String(row.Channel_Type__c).trim();
    }
    return '';
}

function formatVariantWeight(manual, computed) {
    if (manual !== null && manual !== undefined && manual !== '') {
        return String(manual);
    }
    if (computed !== null && computed !== undefined && computed !== '') {
        return String(computed);
    }
    return '—';
}

function variantWeightNumeric(manual, computed) {
    const raw = manual !== null && manual !== undefined && manual !== ''
        ? manual
        : computed;
    if (raw === null || raw === undefined || raw === '') {
        return 0;
    }
    const n = Number(raw);
    return Number.isFinite(n) && n >= 0 ? n : 0;
}

function formatNormalizedWeightPercent(variantWeight, selectedWeightSum, selectedCount) {
    if (!selectedCount) {
        return '—';
    }
    if (selectedWeightSum > 0) {
        return `${((variantWeight / selectedWeightSum) * 100).toFixed(1)}%`;
    }
    return `${(100 / selectedCount).toFixed(1)}%`;
}

export default class AgentforceCampaignWizard extends NavigationMixin(LightningElement) {
    _recordId;
    _campaignLoadStarted = false;
    campaignObjectInfo;

    @wire(getObjectInfo, { objectApiName: CAMPAIGN_OBJECT })
    wiredCampaignObjectInfo(result) {
        this.campaignObjectInfo = result;
    }

    @api
    get recordId() {
        return this._recordId;
    }

    set recordId(value) {
        this._recordId = value;
        if (value && !this._campaignLoadStarted) {
            this.isEditMode = true;
            this.loadExistingCampaign();
        }
    }

    /** Source campaign to clone: opens the wizard with its settings copied, to be saved as a new draft campaign. */
    @api
    get cloneFromId() {
        return this._cloneFromId;
    }

    set cloneFromId(value) {
        this._cloneFromId = value;
        if (value && !this._recordId && !this._campaignLoadStarted) {
            this.isCloneMode = true;
            this.loadExistingCampaign(value);
        }
    }

    _cloneFromId;
    cloneSourceName = '';

    @track isLoading = false;
    @track isEditMode = false;
    @track isCloneMode = false;
    @track editRecordLoaded = false;

    // --- ACTIVATION TYPE + CAMPAIGN GROUP STATE ---
    @track parentActivationType = '';        // live dictionary label
    @track selectedActivationTypeId = '';    // Campaign.Activation_Type_Dict__c
    @track selectedCampaignGroupId = '';     // Campaign.Campaign_Group_Dict__c (dictionary Id)
    @track selectedCampaignGroupName = '';


    // --- TOPIC DROPDOWN STATE ---
    @track allTopicGoals = []; // [{ id, name, label }]
    @track filteredTopicGoals = [];
    @track isTopicDropdownOpen = false;
    @track topicName = '';
    @track selectedTopicId = '';

    // --- STANDARD COMPONENT STATE ---
    @track campaignName = '';
    @track selectedLocaleId = '';       // Campaign.Locale_Dict__c
    @track selectedLocaleName = '';
    @track _activeLocales = [];
    _localesLoaded = false;
    _localeLabels = new Map();

    @wire(getSalesforceLocales)
    wiredSalesforceLocales({ data, error }) {
        if (data) {
            this._localeLabels = buildLocaleLabelMap(data);
        } else if (error) {
            console.error('Error loading Salesforce locales:', error);
        }
    }
    @track activeFrom = '';
    @track activeTo = '';
    @track campaignDurationDays = '';
    @track eventValidityWindowDays = '';
    @track selectedOfferingType = 'Product Family';
    @track productFamiliesOfferingEnabled = true;
    @track familiesOfNeedsOfferingEnabled = false;
    @track selectedPriorityTier = '';
    // --- EMERGENCY STATE CONTROL ---
    @track isEmergency = false;

    // --- DYNAMIC TIERS ---
    @track _allTiers = [];
    @track _tiersLoaded = false;
    /** Map of tier label → expanded details visibility */
    @track expandedTier = {};

    // --- DYNAMIC CAMPAIGN TYPES ---
    @track _allCampaignTypes = [];

    // --- EXCLUSIONS (tier-gated: manual definitions + other marketing activations) ---
    @track exclusionDefinitions = [];
    @track exclusionSelectedBySource = emptyExclusionSelectedBySource();
    @track exclusionCampaignMemberKey = '';
    @track exclusionForeignKeys = {};
    @track exclusionFieldOptionsByKey = {};
    @track exclusionCatalogHints = { segment: '', dmo: '', dlo: '' };
    @track exclusionCatalogs = emptyExclusionCatalogs();
    _exclusionWorkspaceInitialized = false;
    _exclusionFieldOptionsLoadRequested = new Set();
    @track excludeOtherMarketingActivations = false;
    @track excludeCampaignGroups = false;
    @track excludedCampaignGroupIds = [];
    @track manualExclusionsEnabled = false;
    _data360ExclusionCatalogLoaded = false;
    _data360ExclusionCatalogPromise = null;
    _exclusionSearchTimers = {};

    // --- SCORING (tiers 4+): model picklist or apriori slider ---
    @track scoringConfigurationMethod = 'model';
    @track aprioriScore = 500;
    @track aprioriBaselineScore = null;
    @track aprioriHasSharedState = false;
    @track aprioriHasMixedSharedScores = false;
    @track aprioriChangeConfirmed = false;
    @track showAprioriChangePopover = false;
    @track aprioriSourceCampaignName = '';
    @track aprioriLiveSince = null;
    @track showAprioriOverwriteModal = false;
    @track aprioriOverwriteCheck = null;
    _ownAprioriPairKey = '';
    @track pendingAprioriScore = null;
    aprioriSliderResetKey = 0;
    _aprioriScoreCommitTimer = null;
    @track aprioriScoreValueEditing = false;
    @track aprioriScoreDraft = '';
    @track selectedScoringModelId = '';
    @track selectedScoringModelName = '';
    @track _scoringModels = [];
    scoringModelLoadError = '';

    @track selectAllChecked = false;
    @track channels = [];
    @track channelGroups = [];
    
    // --- DYNAMIC CHECKBOX GRIDS STATE ---
    @track productFamilyOptions = [];
    @track familyOfNeedsOptions = [];

    rawProductFamilies = []; // [{ Id, Name, ... }]
    rawFamilyOfNeeds = [];
    productFamilyById = {};
    familyOfNeedsById = {};
    @track productFamilyToFoN = {};
    @track fonToProductFamilies = {};
    @track productFamilyByRecordType = {};
    @track productFamilyCustomerTypes = {};
    @track fonCustomerTypes = {};
    @track groupedProductFamilyOptions = [];

    // --- MATCHING OFFERS LIST BUILDER ---
    @track matchingOffers = [];
    @track isLoadingOffers = false;
    @track offerSearchTerm = '';
    @track selectedOfferIds = [];
    _offerFetchTimer = null;

    // --- SELECTED-OFFER SUMMARY (shown on the Summary step) ---
    @track offerSummaries = [];
    @track expandedOfferParams = {};
    /** Accordion: at most one Matching Active Offers row expanded for in-wizard preview. */
    @track expandedOfferPreviewId = null;
    /** Lazy-loaded getOfferSummaries payloads keyed by Offer__c Id. */
    @track offerPreviewById = {};
    @track offerPreviewLoadingId = null;
    @track offerPreviewErrorById = {};

    // --- COPY ASSIGNMENT -- 
    @track activeCopyChannelValue = '';
    /** Channel type → enabled for copy assignment (replaces step 1 channel selection). */
    @track copyChannelEnabledByType = {};
    /** Ordered Channel_Type__c values from active Marketing Dictionary channels. */
    @track activeCopyChannelTypes = [];
    @track copyVariantData = []; // Raw fetched variants matching step 2
    @track selectedCopyVariantIds = []; // Master list of assigned variants across all channels
    @track isLoadingCopy = false;

    // Offers saved on the campaign (edit mode). Restored active-only from junction.
    editSavedOfferIds = null;
    editSavedCopyVariantIds = null;

    /** Channel type → dictionary Channel_Icon__c (first row wins per type). */
    channelIconByType = {};

    // --- EDIT MODE PRE-SELECTED VALUES ---
    editProductFamilyValues = null;
    editFamilyOfNeedsValues = null;
    editChannelValues = null;

    // --- PRODUCT FAMILY FILTER STATE ---
    @track pfFilterCustomerTypes = [];
    @track pfFilterRecordTypes = [];
    @track pfFilterFon = '';

    // --- FAMILY OF NEEDS FILTER STATE ---
    @track fonFilterCustomerTypes = [];

    // --- WIZARD STEP STATE ---
    @track currentStep = 1;
    @track isProductFamilySectionOpen = true;
    @track isFonSectionOpen = true;


    offeringTypesData = [
        { label: 'Product Family', value: 'Product Family' },
        { label: 'Family of Needs', value: 'Family of Needs' }
    ];

    // --- LIFECYCLE HOOKS ---
    connectedCallback() {
        this.loadTiers();
        this.loadCampaignTypes();
        this.loadLocales();
        this.loadScoringModels();
        this.loadTopicDictionary();
        this.loadProductOfferingCatalogue();
        this.loadOfferingDefinitionSettings();
        document.addEventListener('click', this.handleOutsideClickBound = this.handleOutsideClick.bind(this));
        if (this.recordId && !this._campaignLoadStarted) {
            this.isEditMode = true;
            this.loadExistingCampaign();
        } else if (this.cloneFromId && !this._campaignLoadStarted) {
            this.isCloneMode = true;
            this.loadExistingCampaign(this.cloneFromId);
        }
    }

    disconnectedCallback() {
        document.removeEventListener('click', this.handleOutsideClickBound);
    }

    renderedCallback() {
        if (!this.isManualExclusionsActive) {
            if (!this.showManualExclusionDefinitions) {
                this._exclusionWorkspaceInitialized = false;
            }
            return;
        }
        if (this._exclusionWorkspaceInitialized) {
            return;
        }
        this._ensureExclusionWorkspaceRow();
        this._ensureSegmentExclusionCatalogOnly();
        this._exclusionWorkspaceInitialized = true;
    }

    loadTiers() {
        getCampaignTiers()
            .then(data => {
                this._allTiers = data || [];
                this._tiersLoaded = true;
            })
            .catch(err => console.error('Error loading tiers:', err));
    }

    loadLocales() {
        getActiveLocales()
            .then(rows => {
                this._activeLocales = rows || [];
                this._localesLoaded = true;
                this._applyDefaultLocale();
            })
            .catch(err => console.error('Error loading locales:', err));
    }

    /** Prefill the dictionary default locale when the campaign has none. */
    _applyDefaultLocale() {
        if (!this._localesLoaded) return;
        if ((this.isEditMode || this.isCloneMode) && !this.editRecordLoaded) return;
        if (this.selectedLocaleId) {
            const match = this._activeLocales.find(l => l.Id === this.selectedLocaleId);
            if (match) this.selectedLocaleName = match.Name;
            return;
        }
        const preferred = this._activeLocales.find(l => l.Is_Default__c === true);
        if (preferred) {
            this.selectedLocaleId = preferred.Id;
            this.selectedLocaleName = preferred.Name;
        }
    }

    get localeOptions() {
        const options = (this._activeLocales || []).map(l => {
            const text = localeDisplay(l.Name, this._localeLabels);
            return {
                label: l.Is_Default__c ? `${text} (default)` : text,
                value: l.Id
            };
        });
        if (this.selectedLocaleId && !options.some(o => o.value === this.selectedLocaleId)) {
            options.unshift({
                label: `${localeDisplay(this.selectedLocaleName, this._localeLabels) || 'Current locale'} (inactive)`,
                value: this.selectedLocaleId
            });
        }
        return options;
    }

    handleLocaleChange(event) {
        this.selectedLocaleId = event.detail.value || '';
        const match = (this._activeLocales || []).find(l => l.Id === this.selectedLocaleId);
        this.selectedLocaleName = match ? match.Name : '';
    }

    get summaryLocale() {
        return localeDisplay(this.selectedLocaleName, this._localeLabels) || '—';
    }

    get selectedLocaleHelp() {
        return this.selectedLocaleName ? localeDisplay(this.selectedLocaleName, this._localeLabels) : '';
    }

    loadCampaignTypes() {
        getCampaignTypes()
            .then(data => {
                this._allCampaignTypes = data || [];
                this._resolveActivationTypeId();
            })
            .catch(err => console.error('Error loading campaign types:', err));
    }

    _ensureData360ExclusionCatalog() {
        if (this._data360ExclusionCatalogLoaded) {
            return Promise.resolve();
        }
        if (this._data360ExclusionCatalogPromise) {
            return this._data360ExclusionCatalogPromise;
        }
        this._data360ExclusionCatalogPromise = getExclusionOptions()
            .then(data => {
                const segmentOptions = mapSegmentOptionsFromApex(data?.segments);
                this.exclusionCatalogHints = {
                    segment: data?.segmentHint || '',
                    dmo: data?.dmoHint || '',
                    dlo: data?.dloHint || ''
                };
                this.exclusionCatalogs = {
                    ...this.exclusionCatalogs,
                    segmentOptions,
                    dmoOptions: [],
                    dloOptions: []
                };
                this._applyExclusionCatalogsToAllRows();
                this._data360ExclusionCatalogLoaded = true;
            })
            .catch(err => {
                console.error('Data360 exclusion catalogue load failed:', err);
                this._data360ExclusionCatalogLoaded = true;
            });
        return this._data360ExclusionCatalogPromise;
    }

    _tierRecordForLabel(tierLabel) {
        if (!tierLabel) return null;
        return this._allTiers.find(t => this.tierLabel(t) === tierLabel) || null;
    }

    _tierAllowsManualExclusions(tierLabel) {
        return isTierExclusionEnabled(this._tierRecordForLabel(tierLabel), 'Excl_Manual_Suppressions__c');
    }

    _tierAllowsOtherMarketingActivations(tierLabel) {
        return isTierExclusionEnabled(
            this._tierRecordForLabel(tierLabel),
            'Excl_Other_Marketing_Activations__c'
        );
    }

    _tierAllowsCampaignGroups(tierLabel) {
        return isTierExclusionEnabled(this._tierRecordForLabel(tierLabel), 'Excl_Campaign_Groups__c');
    }

    _parseExcludedCampaignGroupIds(raw) {
        return String(raw || '')
            .split(/[,;\s]+/)
            .map(part => part.trim())
            .filter(Boolean);
    }

    _hydrateExclusionsFromCampaign(campaign) {
        this.exclusionDefinitions = [];
        this.exclusionSelectedBySource = emptyExclusionSelectedBySource();
        this.exclusionCampaignMemberKey = '';
        this.exclusionForeignKeys = {};
        this.exclusionFieldOptionsByKey = {};
        this._exclusionFieldOptionsLoadRequested = new Set();
        if (!campaign) return;

        let parsed = [];
        const rawJson = campaign.Campaign_Exclusions_JSON__c;
        if (rawJson) {
            try {
                const data = JSON.parse(rawJson);
                if (Array.isArray(data)) {
                    parsed = data.filter(row => row && row.source);
                }
            } catch (e) {
                console.warn('Could not parse Campaign_Exclusions_JSON__c', e);
            }
        }

        if (!parsed.length) {
            if (campaign.Suppression_Campaign__c) {
                parsed.push({
                    source: 'campaign',
                    value: campaign.Suppression_Campaign__c,
                    display: campaign.Suppression_Campaign__r?.Name || campaign.Suppression_Campaign__c
                });
            }
            if (campaign.Suppression_Report_Id__c) {
                parsed.push({
                    source: 'report',
                    value: campaign.Suppression_Report_Id__c,
                    display: campaign.Suppression_Report_Id__c
                });
            }
            if (campaign.Suppression_Segment__c) {
                parsed.push({
                    source: 'segment',
                    value: campaign.Suppression_Segment__c,
                    display: campaign.Suppression_Segment__c
                });
            }
        }

        const selected = emptyExclusionSelectedBySource();
        const foreignKeys = {};
        parsed.forEach(row => {
            const ids = parseMultiExclusionValues(row);
            ids.forEach(id => {
                if (!(selected[row.source] || []).includes(id)) {
                    selected[row.source].push(id);
                }
                if (row.mapping) {
                    if (!this.exclusionCampaignMemberKey && row.mapping.qualificationColumn) {
                        this.exclusionCampaignMemberKey = row.mapping.qualificationColumn;
                    }
                    if (row.mapping.foreignKeyColumn) {
                        foreignKeys[exclusionMappingKey(row.source, id)] = row.mapping.foreignKeyColumn;
                    }
                }
            });
        });
        this.exclusionSelectedBySource = selected;
        this.exclusionForeignKeys = foreignKeys;

        const firstActiveSource = EXCLUSION_SOURCE_KEYS.find(
            key => (selected[key] || []).length > 0
        ) || 'campaign';
        this.exclusionDefinitions = [this._buildExclusionWorkspaceRow(firstActiveSource)];
        this.manualExclusionsEnabled = EXCLUSION_SOURCE_KEYS.some(
            key => (selected[key] || []).length > 0
        );

        if ((selected.segment || []).length) {
            // Segments only — DMO/DLO are search-on-demand; campaign/report catalogs load when picker opens.
            // eslint-disable-next-line @lwc/lwc/no-async-operation
            setTimeout(() => this._ensureData360ExclusionCatalog(), 0);
        }
        this.excludeOtherMarketingActivations = !!campaign.Exclude_Other_Marketing_Activations__c;
        this.excludeCampaignGroups = !!campaign.Exclude_Campaign_Groups__c;
        this.excludedCampaignGroupIds = this._parseExcludedCampaignGroupIds(
            campaign.Exclude_Campaign_Group_Dict_Ids__c
        );
        // eslint-disable-next-line @lwc/lwc/no-async-operation
        setTimeout(() => {
            this._ensureExclusionWorkspaceRow();
            EXCLUSION_SOURCE_KEYS.forEach(source => {
                (this.exclusionSelectedBySource[source] || []).forEach(recordId => {
                    this._requestExclusionFieldOptions(source, recordId);
                });
            });
        }, 0);
    }

    _activeExclusionRow() {
        return (this.exclusionDefinitions || [])[0] || null;
    }

    _applyExclusionCatalogsToRow(row) {
        const catalogs = this.exclusionCatalogs || emptyExclusionCatalogs();
        return {
            ...row,
            campaignOptions: catalogs.campaignOptions || [],
            reportOptions: catalogs.reportOptions || [],
            segmentOptions: catalogs.segmentOptions || [],
            dmoOptions: catalogs.dmoOptions || [],
            dloOptions: catalogs.dloOptions || []
        };
    }

    _applyExclusionCatalogsToAllRows() {
        this.exclusionDefinitions = (this.exclusionDefinitions || []).map(row =>
            this._applyExclusionCatalogsToRow(row)
        );
    }

    _buildExclusionWorkspaceRow(source) {
        const selected = this.exclusionSelectedBySource || emptyExclusionSelectedBySource();
        return this._applyExclusionCatalogsToRow(newExclusionRow({
            source,
            selectedCampaignIds: [...(selected.campaign || [])],
            selectedReportIds: [...(selected.report || [])],
            selectedSegmentIds: [...(selected.segment || [])],
            selectedDmoIds: [...(selected.dmo || [])],
            selectedDloIds: [...(selected.dlo || [])]
        }));
    }

    _ensureSegmentExclusionCatalogOnly() {
        if (!this.isManualExclusionsActive) {
            return;
        }
        this._ensureData360ExclusionCatalog();
    }

    _syncActiveRowToSelectedStore() {
        const row = this._activeExclusionRow();
        if (!row) return;
        const next = {
            campaign: [...(row.selectedCampaignIds || [])],
            report: [...(row.selectedReportIds || [])],
            segment: [...(row.selectedSegmentIds || [])],
            dmo: [...(row.selectedDmoIds || [])],
            dlo: [...(row.selectedDloIds || [])]
        };
        const prev = this.exclusionSelectedBySource || emptyExclusionSelectedBySource();
        const unchanged = EXCLUSION_SOURCE_KEYS.every(
            key => JSON.stringify(prev[key] || []) === JSON.stringify(next[key] || [])
        );
        if (unchanged) {
            return;
        }
        this.exclusionSelectedBySource = next;
    }

    _ensureExclusionWorkspaceRow() {
        if (!this.isManualExclusionsActive) {
            return;
        }
        if ((this.exclusionDefinitions || []).length === 0) {
            this.exclusionDefinitions = [this._buildExclusionWorkspaceRow('campaign')];
        }
    }

    _catalogOptionsForSource(source) {
        const catalogs = this.exclusionCatalogs || emptyExclusionCatalogs();
        if (source === 'campaign') return catalogs.campaignOptions || [];
        if (source === 'report') return catalogs.reportOptions || [];
        if (source === 'segment') return catalogs.segmentOptions || [];
        if (source === 'dmo') return catalogs.dmoOptions || [];
        if (source === 'dlo') return catalogs.dloOptions || [];
        return [];
    }

    _displayLabelForExclusionRecord(source, recordId) {
        const options = this._catalogOptionsForSource(source);
        if (source === 'campaign') {
            const match = options.find(o => o.id === recordId);
            return match ? campaignDisplayLabel(match) : recordId;
        }
        if (source === 'report') {
            const match = options.find(o => o.id === recordId);
            return match ? reportDisplayLabel(match) : recordId;
        }
        if (source === 'segment') {
            const match = options.find(o => o.id === recordId);
            return match ? segmentDisplayLabel(match) : recordId;
        }
        if (source === 'dmo' || source === 'dlo') {
            const match = options.find(o => o.id === recordId);
            return match ? dataCloudCatalogDisplayLabel(match) : recordId;
        }
        return recordId;
    }

    _serializeExclusionDefinitions() {
        if (!this.isManualExclusionsActive) {
            return [];
        }
        this._syncActiveRowToSelectedStore();
        const selected = this.exclusionSelectedBySource || emptyExclusionSelectedBySource();
        const serialized = [];
        EXCLUSION_SOURCE_KEYS.forEach(source => {
            (selected[source] || []).forEach(recordId => {
                const mapKey = exclusionMappingKey(source, recordId);
                const foreignKeyColumn = this.exclusionForeignKeys[mapKey];
                if (!isExclusionRowMappingComplete(this.exclusionCampaignMemberKey, foreignKeyColumn)) {
                    return;
                }
                const display = this._displayLabelForExclusionRecord(source, recordId);
                serialized.push({
                    source,
                    value: recordId,
                    values: [recordId],
                    display,
                    mapping: {
                        qualificationColumn: this.exclusionCampaignMemberKey.trim(),
                        foreignKeyColumn: String(foreignKeyColumn).trim()
                    }
                });
            });
        });
        return serialized;
    }

    _countSelectedExclusions() {
        const selected = this.exclusionSelectedBySource || emptyExclusionSelectedBySource();
        return EXCLUSION_SOURCE_KEYS.reduce(
            (sum, key) => sum + (selected[key] || []).length,
            0
        );
    }

    _countUnmappedExclusions() {
        const selected = this.exclusionSelectedBySource || emptyExclusionSelectedBySource();
        let unmapped = 0;
        EXCLUSION_SOURCE_KEYS.forEach(source => {
            (selected[source] || []).forEach(recordId => {
                const fk = this.exclusionForeignKeys[exclusionMappingKey(source, recordId)];
                if (!isExclusionRowMappingComplete(this.exclusionCampaignMemberKey, fk)) {
                    unmapped += 1;
                }
            });
        });
        return unmapped;
    }

    _validateExclusionMappingsForSave() {
        if (!this.isManualExclusionsActive) {
            return null;
        }
        this._syncActiveRowToSelectedStore();
        const selectedCount = this._countSelectedExclusions();
        if (selectedCount === 0) {
            return null;
        }
        const unmapped = this._countUnmappedExclusions();
        if (!String(this.exclusionCampaignMemberKey || '').trim()) {
            return 'Enter the campaign member key used for qualification (segment or data graph).';
        }
        if (unmapped > 0) {
            return `Select a match attribute for all ${unmapped} selected exclusion record(s). Only fully mapped exclusions are saved.`;
        }
        return null;
    }

    _requestExclusionFieldOptions(source, recordId) {
        const key = exclusionMappingKey(source, recordId);
        if (this.exclusionFieldOptionsByKey[key] || this._exclusionFieldOptionsLoadRequested.has(key)) {
            return;
        }
        this._exclusionFieldOptionsLoadRequested.add(key);
        getExclusionRecordFieldOptions({ source, recordKey: recordId })
            .then(rows => {
                const options = (rows || []).map(r => ({ label: r.label, value: r.value }));
                this.exclusionFieldOptionsByKey = {
                    ...this.exclusionFieldOptionsByKey,
                    [key]: options
                };
            })
            .catch(err => {
                console.error('Exclusion field options load failed:', err);
                this.exclusionFieldOptionsByKey = {
                    ...this.exclusionFieldOptionsByKey,
                    [key]: []
                };
            });
    }

    _afterExclusionSelectionChange(source, recordId) {
        if (recordId) {
            this._requestExclusionFieldOptions(source, recordId);
        }
    }

    handleCampaignMemberKeyChange(event) {
        this.exclusionCampaignMemberKey = event.target.value || '';
    }

    handleExclusionForeignKeyChange(event) {
        const source = event.currentTarget.dataset.source;
        const recordId = event.currentTarget.dataset.recordId;
        const value = event.detail.value;
        if (!source || !recordId) return;
        this.exclusionForeignKeys = {
            ...this.exclusionForeignKeys,
            [exclusionMappingKey(source, recordId)]: value
        };
    }

    _hasCampaignField(fieldApiName) {
        const described = this.campaignObjectInfo?.data?.fields;
        if (!described) {
            return false;
        }
        return Object.prototype.hasOwnProperty.call(described, fieldApiName);
    }

    _applyExclusionsToSaveFields(fields) {
        const defs = this._serializeExclusionDefinitions();
        if (this._hasCampaignField('Campaign_Exclusions_JSON__c')) {
            fields['Campaign_Exclusions_JSON__c'] = defs.length ? JSON.stringify(defs) : null;
        }
        if (this._hasCampaignField('Suppression_Campaign__c')) {
            fields['Suppression_Campaign__c'] = null;
        }
        if (this._hasCampaignField('Suppression_Report_Id__c')) {
            fields['Suppression_Report_Id__c'] = null;
        }
        if (this._hasCampaignField('Suppression_Segment__c')) {
            fields['Suppression_Segment__c'] = null;
        }

        const first = (source) => defs.find(d => d.source === source);
        const campaign = first('campaign');
        const report = first('report');
        const segment = first('segment');
        if (campaign && this._hasCampaignField('Suppression_Campaign__c')) {
            const firstId = Array.isArray(campaign.values) && campaign.values.length
                ? campaign.values[0]
                : (campaign.value || '').split(',')[0];
            fields['Suppression_Campaign__c'] = firstId || null;
        }
        if (report && this._hasCampaignField('Suppression_Report_Id__c')) {
            const firstReportId = Array.isArray(report.values) && report.values.length
                ? report.values[0]
                : (report.value || '').split(',')[0];
            fields['Suppression_Report_Id__c'] = firstReportId || null;
        }
        if (segment && this._hasCampaignField('Suppression_Segment__c')) {
            const firstSegment = Array.isArray(segment.values) && segment.values.length
                ? segment.values[0]
                : (segment.value || '').split(',')[0];
            fields['Suppression_Segment__c'] = firstSegment || null;
        }
        if (this._hasCampaignField('Exclude_Other_Marketing_Activations__c')) {
            fields['Exclude_Other_Marketing_Activations__c'] = this.showOtherMarketingActivationsOption
                ? this.excludeOtherMarketingActivations === true
                : false;
        }
        if (this._hasCampaignField('Exclude_Campaign_Groups__c')) {
            fields['Exclude_Campaign_Groups__c'] = this.showCampaignGroupsExclusionOption
                ? this.excludeCampaignGroups === true
                : false;
        }
        if (this._hasCampaignField('Exclude_Campaign_Group_Dict_Ids__c')) {
            const ids = this.showCampaignGroupsExclusionOption
                && this.excludeCampaignGroups
                && (this.excludedCampaignGroupIds || []).length
                ? [...this.excludedCampaignGroupIds]
                : [];
            fields['Exclude_Campaign_Group_Dict_Ids__c'] = ids.length ? ids.join(',') : null;
        }
    }

    loadScoringModels() {
        this.scoringModelLoadError = '';
        // Same catalogue as Marketing Dictionary → Scoring → Model Definitions.
        getCampaignRecords()
            .then(data => {
                this._scoringModels = (data || []).filter(r => r.Dictionary_Sub_Type__c === 'Scoring Model');
                this._syncSelectedScoringModel();
            })
            .catch(err => {
                console.error('Error loading scoring models:', err);
                this._scoringModels = [];
                this.scoringModelLoadError = err?.body?.message || err?.message || 'Could not load model definitions.';
                this._syncSelectedScoringModel();
            });
    }

    /** Refresh the label when the chosen model is still in Model Definitions. */
    _syncSelectedScoringModel() {
        if (!this.selectedScoringModelId) {
            this.selectedScoringModelName = '';
            return;
        }
        const match = (this._scoringModels || []).find(m => m.Id === this.selectedScoringModelId);
        if (!match) {
            this.selectedScoringModelId = '';
            this.selectedScoringModelName = '';
            return;
        }
        const version = match.Version__c != null ? ` v${match.Version__c}` : '';
        const modelId = match.Model_Id__c ? ` (${match.Model_Id__c})` : '';
        const source = match.Scoring_Model_Source_System__c
            ? ` · ${match.Scoring_Model_Source_System__c}`
            : '';
        const inactive = match.Is_Active__c ? '' : ' · Inactive';
        this.selectedScoringModelName = `${match.Name}${version}${modelId}${source}${inactive}`;
    }

    loadTopicDictionary() {
        getTopicDictionaryRecords()
            .then(data => {
                const topics = (data || []).map(t => ({
                    id: t.Id,
                    name: t.Name,
                    label: t.Name
                }));
                this.allTopicGoals = topics;
                this.filteredTopicGoals = topics;
                this._resolveTopicSelection();
            })
            .catch(err => console.error('Error loading topics:', err));
    }

    loadProductOfferingCatalogue() {
        getProductOfferingCatalogue()
            .then(rows => {
                const catalogue = rows || [];
                this.rawProductFamilies = catalogue.filter(r => r.Dictionary_Sub_Type__c === 'Product Family');
                this.rawFamilyOfNeeds = catalogue.filter(r => r.Dictionary_Sub_Type__c === 'Family of Needs');
                this.productFamilyById = {};
                this.rawProductFamilies.forEach(r => { this.productFamilyById[r.Id] = r; });
                this.familyOfNeedsById = {};
                this.rawFamilyOfNeeds.forEach(r => { this.familyOfNeedsById[r.Id] = r; });
                this.updateOptionLists();
                this.applyEditOfferingSelections();
            })
            .catch(err => console.error('Error loading product offering catalogue:', err));
    }

    _isSalesforceId(token) {
        return typeof token === 'string' && (token.length === 15 || token.length === 18)
            && /^[a-zA-Z0-9]+$/.test(token);
    }

    _resolveTopicSelection() {
        if (!this.allTopicGoals.length) return;
        if (this.selectedTopicId) {
            const match = this.allTopicGoals.find(t => t.id === this.selectedTopicId);
            if (match) {
                this.topicName = match.name;
                return;
            }
        }
        if (this.topicName) {
            const byName = this.allTopicGoals.find(t => t.name === this.topicName);
            if (byName) {
                this.selectedTopicId = byName.id;
                this.topicName = byName.name;
            }
        }
    }

    loadExistingCampaign(sourceId) {
        const campaignId = sourceId || this.recordId;
        if (!campaignId || this._campaignLoadStarted) {
            return;
        }
        this._campaignLoadStarted = true;
        this.isLoading = true;

        const loadPromise = getCampaignById({ campaignId });
        const timeoutPromise = new Promise((_, reject) => {
            // eslint-disable-next-line @lwc/lwc/no-async-operation
            setTimeout(() => reject(new Error('Campaign load timed out')), 25000);
        });

        Promise.race([loadPromise, timeoutPromise])
            .then(campaign => {
                this.isLoading = false;
                if (!campaign) {
                    this.dispatchEvent(new ShowToastEvent({
                        title: 'Campaign not found',
                        message: 'Could not load this campaign record.',
                        variant: 'warning'
                    }));
                    return;
                }
                try {
                    this.populateFromRecord(campaign);
                    if (this.isCloneMode) {
                        this.applyCloneReset(campaign);
                    }
                    this.editRecordLoaded = true;
                    this._applyDefaultLocale();
                    // Defer non-critical heal so it cannot compete with the edit load on the server.
                    healCampaignOfferingLabels().catch(() => {});
                } catch (err) {
                    console.error('Error applying campaign record:', err);
                    this.dispatchEvent(new ShowToastEvent({
                        title: 'Could not open campaign',
                        message: err?.message || 'Unexpected error while loading the wizard.',
                        variant: 'error'
                    }));
                }
            })
            .catch(err => {
                this.isLoading = false;
                console.error('Error loading campaign:', err);
                this.dispatchEvent(new ShowToastEvent({
                    title: 'Could not load campaign',
                    message: err?.body?.message || err?.message || 'Request failed or timed out.',
                    variant: 'error'
                }));
            });
    }

    populateFromRecord(campaign) {
        this.selectedActivationTypeId = campaign.Activation_Type_Dict__c || '';
        this.parentActivationType = campaign.Activation_Type_Dict__r?.Name
            || campaign.Activation_Type__c
            || '';
        this._resolveActivationTypeId();
        this.selectedCampaignGroupId = campaign.Campaign_Group_Dict__c || '';
        this.selectedCampaignGroupName = campaign.Campaign_Group_Dict__r ? campaign.Campaign_Group_Dict__r.Name : '';

        this.selectedLocaleId = campaign.Locale_Dict__c || '';
        this.selectedLocaleName = campaign.Locale_Dict__r ? campaign.Locale_Dict__r.Name : '';
        const baseName = this._extractCampaignBaseName(
            campaign.Name || '',
            this.selectedLocaleName,
            campaign.Activation_Type_Dict__r?.Name || campaign.Activation_Type__c || '',
            this.selectedCampaignGroupName
        );
        this.campaignName = baseName;
        this.activeFrom = campaign.Active_From__c || '';
        this.activeTo = campaign.Active_To__c || '';
        this.campaignDurationDays = campaign.Duration_Days__c != null
            ? String(campaign.Duration_Days__c)
            : '';
        this.eventValidityWindowDays = campaign.Validity_Days__c != null
            ? String(campaign.Validity_Days__c)
            : '';

        this.selectedTopicId = campaign.Topic_Dict__c || '';
        this.topicName = campaign.Topic_Dict__r?.Name
            || campaign.Topic_Name__c
            || '';
        this._resolveTopicSelection();
        this.selectedOfferingType = campaign.Offering_Type__c || 'Product Family';
        // Normalize Campaign picklist casing ("Family of needs" → "Family of Needs")
        if ((this.selectedOfferingType || '').toLowerCase() === 'family of needs') {
            this.selectedOfferingType = 'Family of Needs';
        }
        this.selectedPriorityTier = campaign.Priority_Tier__c || '';
        this.isEmergency = campaign.Priority_Tier__c === 'Tier 1';
        this._hydrateExclusionsFromCampaign(campaign);
        this.selectedScoringModelId = campaign.Scoring_Model_Dict__c || '';
        this.selectedScoringModelName = campaign.Scoring_Model_Dict__r
            ? campaign.Scoring_Model_Dict__r.Name
            : '';

        if (campaign.Scoring_Method__c === 'A-priori') {
            this.scoringConfigurationMethod = 'apriori';
            const score = campaign.Overall_Score__c;
            this.aprioriScore = this.isValidScoreValue(score) ? Number(score) : 500;
            // The campaign's own saved score must survive the live-score lookup for the pair it was saved with.
            this._ownAprioriPairKey = this.isValidScoreValue(score)
                ? this._aprioriPairKey(
                    campaign.Topic_Dict__c,
                    (campaign.Product_Family_Ids__c || '').split(';').map(v => v.trim()).filter(Boolean)
                )
                : '';
        } else {
            this.scoringConfigurationMethod = 'model';
            this.aprioriScore = 500;
            this._ownAprioriPairKey = '';
        }

        if (campaign.Assigned_Channels__c) {
            this.editChannelValues = campaign.Assigned_Channels__c.split(';').map(c => c.trim()).filter(Boolean);
            this.applyEditChannels();
        }

        // Id SSOT preferred; fall back to display field (legacy Names or mid-migrate Ids).
        if (campaign.Product_Family_Ids__c || campaign.Product_Family__c) {
            this.editProductFamilyValues = (campaign.Product_Family_Ids__c || campaign.Product_Family__c)
                .split(';').map(p => p.trim()).filter(Boolean);
        }

        if (campaign.Family_of_Needs_Ids__c || campaign.Family_of_Needs__c) {
            this.editFamilyOfNeedsValues = (campaign.Family_of_Needs_Ids__c || campaign.Family_of_Needs__c)
                .split(';').map(f => f.trim()).filter(Boolean);
        }

        this.applyEditOfferingSelections();
        const sourceId = this.isCloneMode ? this._cloneFromId : this.recordId;
        this.loadSavedCampaignOffers(sourceId);
        this.loadSavedCampaignCopyVariants(sourceId);
        this.loadScoringModels();
    }

    /** A clone keeps every setting of the source but must get its own name and active window. */
    applyCloneReset(campaign) {
        this.cloneSourceName = campaign.Name || '';
        const reset = cloneResetState();
        this.campaignName = reset.campaignName;
        this.activeFrom = reset.activeFrom;
        this.activeTo = reset.activeTo;
    }

    get cloneBanner() {
        return cloneBannerMessage(this.cloneSourceName);
    }

    get cloneActivationNote() {
        return CLONE_ACTIVATION_NOTE;
    }

    get showCloneActivationNote() {
        return this.isCloneMode && this.isStep5;
    }

    get showSwitchToClassic() {
        return !this.isCloneMode;
    }

    /**
     * Restores Product Family / Family of Needs checkboxes from edit-mode pending
     * values. Safe to call before or after dictionary wires resolve: applies when
     * options exist, then clears the pending arrays so later user toggles stick.
     */
    applyEditOfferingSelections() {
        let applied = false;

        if (this.editProductFamilyValues && this.productFamilyOptions.length > 0) {
            const selected = new Set();
            const byName = {};
            this.productFamilyOptions.forEach(o => { byName[o.name] = o.value; });
            this.editProductFamilyValues.forEach(token => {
                if (this._isSalesforceId(token) && this.productFamilyById[token]) {
                    selected.add(token);
                } else if (byName[token]) {
                    selected.add(byName[token]);
                }
            });
            const first = [...selected][0];
            this.productFamilyOptions = this.productFamilyOptions.map(opt => ({
                ...opt,
                checked: opt.value === first
            }));
            this._guideFiltersFromProduct(first);
            this.buildGroupedOptions();
            this.editProductFamilyValues = null;
            applied = true;
        }

        if (this.editFamilyOfNeedsValues && this.familyOfNeedsOptions.length > 0) {
            const selected = new Set();
            const byName = {};
            this.familyOfNeedsOptions.forEach(o => { byName[o.name] = o.value; });
            this.editFamilyOfNeedsValues.forEach(token => {
                if (this._isSalesforceId(token) && this.familyOfNeedsById[token]) {
                    selected.add(token);
                } else if (byName[token]) {
                    selected.add(byName[token]);
                }
            });
            const firstFon = [...selected][0];
            this.familyOfNeedsOptions = this.familyOfNeedsOptions.map(opt => ({
                ...opt,
                checked: opt.value === firstFon
            }));
            this.editFamilyOfNeedsValues = null;
            applied = true;
        }

        if (applied) {
            this.scheduleFetchOffers();
            this.loadScoringModels();
        }
    }

    loadSavedCampaignOffers(sourceId = this.recordId) {
        if (!sourceId) return;
        getCampaignOffers({ campaignId: sourceId })
            .then(data => {
                // Only currently-active offers are returned; expired/inactive ones are dropped.
                this.editSavedOfferIds = (data || []).map(o => o.id);
                this.selectedOfferIds = [...this.editSavedOfferIds];
                this.scheduleFetchOffers();
            })
            .catch(err => console.error('Error loading saved campaign offers:', err));
    }

    loadSavedCampaignCopyVariants(sourceId = this.recordId) {
        if (!sourceId) return;
        getCampaignCopyVariants({ campaignId: sourceId })
            .then(data => {
                this.editSavedCopyVariantIds = (data || []).map(row => row.id);
                this.selectedCopyVariantIds = [...this.editSavedCopyVariantIds];
            })
            .catch(err => console.error('Error loading saved campaign copy variants:', err));
    }

    // --- CAMPAIGN TYPE / GROUP DERIVATION ---
    _activationTypeKey(value) {
        return (value || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    }

    _resolveActivationTypeId() {
        if (this.selectedActivationTypeId) {
            const byId = (this._allCampaignTypes || []).find(ct => ct.Id === this.selectedActivationTypeId);
            if (byId) {
                this.parentActivationType = byId.Name || this.parentActivationType;
                return;
            }
        }
        const key = this._activationTypeKey(this.parentActivationType);
        if (!key) return;
        const byName = (this._allCampaignTypes || []).find(ct => this._activationTypeKey(ct.Name) === key);
        if (byName) {
            this.selectedActivationTypeId = byName.Id;
            this.parentActivationType = byName.Name || this.parentActivationType;
        }
    }

    get matchedCampaignType() {
        if (this.selectedActivationTypeId) {
            const byId = (this._allCampaignTypes || []).find(ct => ct.Id === this.selectedActivationTypeId);
            if (byId) return byId;
        }
        const key = this._activationTypeKey(this.parentActivationType);
        if (!key) return null;
        return (this._allCampaignTypes || []).find(ct => this._activationTypeKey(ct.Name) === key) || null;
    }

    /** Campaign group rules for the chosen activation type (see c/campaignGroupRules). */
    get campaignGroupGate() {
        return campaignGroupGate(this.matchedCampaignType, this.selectedCampaignGroupId);
    }

    get showCampaignGroup() {
        return this.campaignGroupGate.showPicklist;
    }

    get campaignGroupOptions() {
        return this.campaignGroupGate.options;
    }

    get showNoCampaignGroupsAlert() {
        return this.campaignGroupGate.showNoGroupsAlert;
    }

    get noCampaignGroupsMessage() {
        return NO_CAMPAIGN_GROUPS_MESSAGE;
    }

    get campaignGroupPlaceholder() {
        return this.campaignGroupGate.hasGroups ? 'Select a campaign group...' : 'No campaign groups configured';
    }

    _selectedCampaignGroupLabel() {
        const opt = (this.campaignGroupOptions || []).find(
            o => o.value === this.selectedCampaignGroupId
        );
        return (opt?.label || this.selectedCampaignGroupName || '').trim();
    }

    get selectedCampaignGroup() {
        return this.campaignGroupOptions.find(g => g.value === this.selectedCampaignGroupId) || null;
    }

    get displayCampaignGroupName() {
        return this.selectedCampaignGroup?.label || this.selectedCampaignGroupName || '—';
    }

    handleSelectActivation(event) {
        const id = event.target.value;
        if (!id || id === this.selectedActivationTypeId) return;
        const ct = (this._allCampaignTypes || []).find(t => t.Id === id);
        this.selectedActivationTypeId = id;
        this.parentActivationType = ct?.Name || '';
        this.selectedCampaignGroupId = '';
        this.selectedCampaignGroupName = '';
        this.campaignDurationDays = '';
        this.eventValidityWindowDays = '';
        if (!ct?.Include_In_Emergency__c) {
            this.isEmergency = false;
        }
        this.selectedPriorityTier = this.isEmergency ? this.tierLabelForNumber(1) : '';
    }

    handleCampaignGroupChange(event) {
        this.selectedCampaignGroupId = event.detail.value;
        const opt = this.campaignGroupOptions.find(o => o.value === this.selectedCampaignGroupId);
        this.selectedCampaignGroupName = opt ? opt.label : '';
        if (!this.showCampaignDurationField) {
            this.campaignDurationDays = '';
        }
        if (!this.showEventValidityWindowField) {
            this.eventValidityWindowDays = '';
        }
    }

    @wire(getChannelDictionaryRecords)
    wiredChannelDictionary({ error, data }) {
        if (data) {
            const groupMap = {};
            const allChannels = [];

            const iconByType = {};
            data.forEach(rec => {
                if (rec.Is_Active__c !== true) {
                    return;
                }
                const type = (rec.Name || 'Other').trim() || 'Other';
                const icon = rec.Channel_Icon__c || 'utility:connected_apps';
                if (!iconByType[type]) {
                    iconByType[type] = icon;
                }
                const disabled = false;
                if (!groupMap[type]) {
                    groupMap[type] = { type, icon, items: [] };
                }
                // New campaigns start with channels unchecked to avoid accidental all-channel selection.
                // Edit mode restores the campaign's previously assigned channels.
                const isActive = this.editChannelValues
                    ? this.editChannelValues.includes(rec.Name)
                    : false;
                allChannels.push({
                    label: rec.Name,
                    value: rec.Name,
                    channelType: type,
                    icon,
                    checked: isActive,
                    disabled
                });
                groupMap[type].items.push({
                    label: rec.Name,
                    value: rec.Name,
                    channelType: type,
                    icon: rec.Channel_Icon__c || 'utility:connected_apps',
                    active: isActive,
                    disabled,
                    buttonClass: disabled
                        ? 'slds-button slds-button_neutral channel-btn channel-btn-disabled'
                        : (isActive ? 'slds-button slds-button_neutral channel-btn channel-btn-active' : 'slds-button slds-button_neutral channel-btn channel-btn-inactive'),
                    iconClass: isActive ? 'channel-icon-active' : 'channel-icon-inactive',
                    title: disabled ? `${rec.Name} is inactive in Marketing Dictionary` : rec.Name
                });
            });

            this.channelIconByType = iconByType;
            this.channelGroups = Object.values(groupMap);
            this.channels = allChannels;
            const enabledChannels = allChannels.filter(c => !c.disabled);
            this.selectAllChecked = enabledChannels.length > 0 && enabledChannels.every(c => c.checked);
            this._refreshActiveCopyChannelTypes(data);
            this._initializeCopyChannelEnables();
        } else if (error) {
            console.error('Error fetching channel dictionary records:', error);
        }
    }

    applyEditChannels() {
        if (!this.editChannelValues || !this.channelGroups.length) return;
        this.channelGroups = this.channelGroups.map(group => ({
            ...group,
            items: group.items.map(ch => {
                const isActive = this.editChannelValues.includes(ch.label);
                return {
                    ...ch,
                    active: isActive,
                    buttonClass: ch.disabled
                        ? 'slds-button slds-button_neutral channel-btn channel-btn-disabled'
                        : (isActive ? 'slds-button slds-button_neutral channel-btn channel-btn-active' : 'slds-button slds-button_neutral channel-btn channel-btn-inactive'),
                    iconClass: isActive ? 'channel-icon-active' : 'channel-icon-inactive',
                    icon: ch.icon
                };
            })
        }));
        this.channels = this.channels.map(ch => ({
            ...ch,
            checked: this.editChannelValues.includes(ch.label)
        }));
        const enabledChannels = this.channels.filter(c => !c.disabled);
        this.selectAllChecked = enabledChannels.length > 0 && enabledChannels.every(c => c.checked);
        this._initializeCopyChannelEnables();
    }

    _refreshActiveCopyChannelTypes(records) {
        const types = [];
        const seen = new Set();
        (records || []).forEach(rec => {
            if (rec.Is_Active__c !== true) return;
            const type = (rec.Name || 'Other').trim() || 'Other';
            if (seen.has(type)) return;
            seen.add(type);
            types.push(type);
        });
        this.activeCopyChannelTypes = types;
    }

    _initializeCopyChannelEnables() {
        const next = { ...this.copyChannelEnabledByType };
        (this.activeCopyChannelTypes || []).forEach(type => {
            if (next[type] === undefined) {
                next[type] = false;
            }
        });
        if (this.editChannelValues?.length) {
            this.channels.forEach(ch => {
                if (!ch.disabled && ch.checked && ch.channelType) {
                    next[ch.channelType] = true;
                }
            });
        }
        this.copyChannelEnabledByType = next;
        this._syncChannelChecksFromCopyEnables();
    }

    _syncChannelChecksFromCopyEnables() {
        this.channels = this.channels.map(ch => ({
            ...ch,
            checked: !ch.disabled && !!this.copyChannelEnabledByType[ch.channelType]
        }));
        this.channelGroups = this.channelGroups.map(group => ({
            ...group,
            items: group.items.map(ch => {
                const active = !ch.disabled && !!this.copyChannelEnabledByType[ch.channelType];
                return {
                    ...ch,
                    active,
                    buttonClass: ch.disabled
                        ? 'slds-button slds-button_neutral channel-btn channel-btn-disabled'
                        : (active ? 'slds-button slds-button_neutral channel-btn channel-btn-active' : 'slds-button slds-button_neutral channel-btn channel-btn-inactive'),
                    iconClass: active ? 'channel-icon-active' : 'channel-icon-inactive'
                };
            })
        }));
        const enabledChannels = this.channels.filter(c => !c.disabled);
        this.selectAllChecked = enabledChannels.length > 0 && enabledChannels.every(c => c.checked);
    }

    _isCopyChannelTypeEnabled(channelType) {
        return !!this.copyChannelEnabledByType[channelType];
    }

    // Topic + Product Family / FoN catalogues load imperatively (Id + Name SSOT).
    // Keep name-keyed dependency maps from these wires for badges / filters / offer matching.

    @wire(getProductFamilyByRecordType)
    wiredRecordTypeMap({ error, data }) {
        if (data) {
            this.productFamilyByRecordType = data;
            this.buildGroupedOptions();
        } else if (error) {
            console.error('Error fetching record type map:', error);
        }
    }

    @wire(getProductFamilyCustomerTypes)
    wiredCustomerTypes({ error, data }) {
        if (data) {
            this.productFamilyCustomerTypes = data;
            this.updateOptionLists();
        } else if (error) {
            console.error('Error fetching customer types:', error);
        }
    }

    @wire(getFamilyOfNeedsCustomerTypes)
    wiredFonCustomerTypes({ error, data }) {
        if (data) {
            this.fonCustomerTypes = data;
            this.updateOptionLists();
        } else if (error) {
            console.error('Error fetching FoN customer types:', error);
        }
    }

    @wire(getProductFamilyDependencies)
    wiredDependencies({ error, data }) {
        if (data) {
            this.productFamilyToFoN = data;
            const inverseMap = {};
            for (const [family, fons] of Object.entries(data)) {
                if (fons && Array.isArray(fons)) {
                    fons.forEach(fon => {
                        if (!inverseMap[fon]) inverseMap[fon] = [];
                        if (!inverseMap[fon].includes(family)) inverseMap[fon].push(family);
                    });
                }
            }
            this.fonToProductFamilies = inverseMap;
            this.updateOptionLists();
        } else if (error) {
            console.error('Error fetching dependencies:', error);
        }
    }

    loadOfferingDefinitionSettings() {
        getOfferingDefinitionSettings()
            .then(settings => {
                this.productFamiliesOfferingEnabled = settings?.productFamilies !== false;
                this.familiesOfNeedsOfferingEnabled = settings?.familiesOfNeeds === true;
                this._syncOfferingTypeAvailability();
            })
            .catch(err => console.error('Error loading offering definition settings:', err));
    }

    updateOptionLists() {
        const enabledFamilies = this.rawProductFamilies || [];
        if (enabledFamilies.length > 0 && typeof enabledFamilies[0] === 'object') {
            this.productFamilyOptions = enabledFamilies.map(rec => {
                const name = rec.Name;
                const existing = this.productFamilyOptions.find(opt => opt.value === rec.Id);
                let isChecked = false;
                if (this.editProductFamilyValues) {
                    isChecked = this.editProductFamilyValues.includes(rec.Id)
                        || this.editProductFamilyValues.includes(name);
                } else if (existing) {
                    isChecked = existing.checked;
                }
                return {
                    label: name,
                    value: rec.Id,
                    name,
                    inputId: `wiz-pf-${rec.Id}`,
                    checked: isChecked,
                    fons: this.productFamilyToFoN[name] || (
                        rec.Related_Family_of_Needs__r?.Name ? [rec.Related_Family_of_Needs__r.Name] : []
                    ),
                    customerTypes: this.productFamilyCustomerTypes[name] || []
                };
            });
            this._keepSingleChecked(this.productFamilyOptions);
        } else {
            this.productFamilyOptions = [];
        }

        const enabledNeeds = this.rawFamilyOfNeeds || [];
        if (enabledNeeds.length > 0 && typeof enabledNeeds[0] === 'object') {
            this.familyOfNeedsOptions = enabledNeeds.map(rec => {
                const name = rec.Name;
                const existing = this.familyOfNeedsOptions.find(opt => opt.value === rec.Id);
                let isChecked = false;
                if (this.editFamilyOfNeedsValues) {
                    isChecked = this.editFamilyOfNeedsValues.includes(rec.Id)
                        || this.editFamilyOfNeedsValues.includes(name);
                } else if (existing) {
                    isChecked = existing.checked;
                }
                const relatedFamilies = this.fonToProductFamilies[name] || [];
                return {
                    label: name,
                    value: rec.Id,
                    name,
                    inputId: `wiz-fon-${rec.Id}`,
                    checked: isChecked,
                    families: relatedFamilies,
                    customerTypes: this.fonCustomerTypes[name] || [],
                    tooltip: relatedFamilies.length > 0
                        ? `Product Families: ${relatedFamilies.join(', ')}`
                        : 'No related Product Families'
                };
            });
            this._keepSingleChecked(this.familyOfNeedsOptions);
        } else {
            this.familyOfNeedsOptions = [];
        }
        this._syncOfferingTypeAvailability();
        this.buildGroupedOptions();
        this.applyEditOfferingSelections();
    }

    _keepSingleChecked(options) {
        const chosen = (options || []).find(opt => opt.checked);
        (options || []).forEach(opt => { opt.checked = !!chosen && opt.value === chosen.value; });
    }

    _guideFiltersFromProduct(productId) {
        const opt = (this.productFamilyOptions || []).find(item => item.value === productId);
        if (!opt) return;
        const customerType = (opt.customerTypes || [])[0];
        if (customerType) {
            this.pfFilterCustomerTypes = [customerType];
        }
        const recordTypes = this.productFamilyByRecordType || {};
        for (const [recordType, names] of Object.entries(recordTypes)) {
            if ((names || []).includes(opt.name)) {
                this.pfFilterRecordTypes = [recordType];
                break;
            }
        }
    }

    _syncOfferingTypeAvailability() {
        const productEnabled = this.productFamiliesOfferingEnabled !== false;
        const needsEnabled = this.familiesOfNeedsOfferingEnabled === true;
        if (this.selectedOfferingType === 'Product Family' && !productEnabled && needsEnabled) {
            this.selectedOfferingType = 'Family of Needs';
        } else if (this.selectedOfferingType === 'Family of Needs' && !needsEnabled && productEnabled) {
            this.selectedOfferingType = 'Product Family';
        }
    }

    buildGroupedOptions() {
        if (!this.productFamilyOptions.length) {
            this.groupedProductFamilyOptions = [];
            return;
        }
        const byName = {};
        this.productFamilyOptions.forEach(opt => { byName[opt.name] = opt; });
        const assigned = new Set();
        const groups = [];
        for (const [rtName, familyNames] of Object.entries(this.productFamilyByRecordType || {})) {
            const items = (familyNames || []).map(n => byName[n]).filter(Boolean);
            items.forEach(i => assigned.add(i.value));
            if (items.length) {
                groups.push({ recordType: rtName, items });
            }
        }
        const unassigned = this.productFamilyOptions.filter(opt => !assigned.has(opt.value));
        if (unassigned.length) {
            groups.push({ recordType: 'Other', items: unassigned });
        }
        this.groupedProductFamilyOptions = groups;
    }

    // --- COMBOBOX INTERACTION HANDLERS ---
    handleOutsideClick(event) {
        if (!event.target.closest('.slds-combobox_container')) {
            this.isTopicDropdownOpen = false;
        }
        if (!event.target.closest('.exclusion-multi-picker')) {
            this._closeAllExclusionPickers();
        }
    }

    // Place this method next to your other event handlers (e.g., near handleFamilyOfNeedsChange)
    handleIconClick(event) {
        event.preventDefault();
        event.stopPropagation();
    }

    // Add this getter to control the combobox visibility
    get comboboxClass() {
        return `slds-combobox slds-dropdown-trigger slds-dropdown-trigger_click ${this.isTopicDropdownOpen ? 'slds-is-open' : ''}`;
    }

    handleTopicDropdownToggle(event) {
        event.stopPropagation();
        this.isTopicDropdownOpen = !this.isTopicDropdownOpen;
        if (this.isTopicDropdownOpen) {
            // Show full catalogue when opening; search narrows from handleTopicSearch.
            if (this.selectedTopicId) {
                this.filteredTopicGoals = this.allTopicGoals;
            }
        }
    }

    handleTopicSearch(event) {
        const raw = event.target.value || '';
        this.topicName = raw;
        // Free-text search clears a prior Id selection until the user picks again.
        this.selectedTopicId = '';
        this.isTopicDropdownOpen = true;

        const needle = raw.toLowerCase();
        this.filteredTopicGoals = this.allTopicGoals.filter(t =>
            (t.name || '').toLowerCase().includes(needle)
        );
    }

    handleSelectTopic(event) {
        const selectedId = event.currentTarget.dataset.id;
        const match = this.allTopicGoals.find(t => t.id === selectedId);
        if (match) {
            this.selectedTopicId = match.id;
            this.topicName = match.name;
        } else {
            this.selectedTopicId = selectedId || '';
            this.topicName = event.currentTarget.dataset.name || '';
        }
        this.isTopicDropdownOpen = false;
        if (this.scoringConfigurationMethod === 'apriori') {
            this.loadAprioriContextFromState();
        }
    }

    handleNameChange(event) {
        this.campaignName = event.target.value;
    }

    handleActiveFromChange(event) {
        this.activeFrom = event.target.value;
    }

    handleActiveToChange(event) {
        this.activeTo = event.target.value;
    }

    handleCampaignDurationChange(event) {
        this.campaignDurationDays = event.target.value;
    }

    handleEventValidityWindowChange(event) {
        this.eventValidityWindowDays = event.target.value;
    }
        
    handleOfferingTypeChange(event) {
        this.selectedOfferingType = event.target.value; 
        this.matchingOffers = [];
        this.scheduleFetchOffers();
    }

    handleProductFamilyChange(event) {
        const val = event.target.dataset.value;
        this.productFamilyOptions = this.productFamilyOptions.map(item => ({
            ...item,
            checked: item.value === val
        }));
        this.buildGroupedOptions();
        this.scheduleFetchOffers();
        if (this.scoringConfigurationMethod === 'apriori') {
            this.loadAprioriContextFromState();
        }
    }

    handleCustomerTypeFilter(event) {
        const val = event.currentTarget.dataset.value;
        this.pfFilterCustomerTypes = [val];
        this._clearProductFamilySelection();
    }

    handleRecordTypeFilterBadge(event) {
        const val = event.currentTarget.dataset.value;
        this.pfFilterRecordTypes = [val];
        this._clearProductFamilySelection();
    }

    _clearProductFamilySelection() {
        this.productFamilyOptions = (this.productFamilyOptions || []).map(item => ({
            ...item,
            checked: false
        }));
        this.buildGroupedOptions();
        this.scheduleFetchOffers();
    }

    handleFonFilter(event) {
        this.pfFilterFon = event.target.value;
    }

    handleFonCustomerTypeFilter(event) {
        const val = event.currentTarget.dataset.value;
        if (this.fonFilterCustomerTypes.includes(val)) {
            this.fonFilterCustomerTypes = this.fonFilterCustomerTypes.filter(v => v !== val);
        } else {
            this.fonFilterCustomerTypes = [...this.fonFilterCustomerTypes, val];
        }
    }

    handleFamilyOfNeedsChange(event) {
        const val = event.target.dataset.value;
        this.familyOfNeedsOptions = this.familyOfNeedsOptions.map(item => ({
            ...item,
            checked: item.value === val
        }));
        this.scheduleFetchOffers();
    }

    handleEmergencyToggle() {
        this.isEmergency = !this.isEmergency;
        const stepKey = this.currentStepKey;

        if (this.isEmergency) {
            this.selectedPriorityTier = this.tierLabelForNumber(1);
        } else {
            this.selectedPriorityTier = '';
        }
        this._syncWizardStepAfterTierChange(stepKey);
    }

    /** Display / picklist label for a Campaign_Tier__c row (Name is AutoNumber TIER-000). */
    tierLabelForNumber(tierNumber) {
        return tierNumber != null ? `Tier ${tierNumber}` : '';
    }

    tierLabel(tier) {
        return this.tierLabelForNumber(tier && tier.Tier_Number__c);
    }

    handlePriorityChange(event) {
        if (this.isEmergency) return;
        const input = event.target;
        if (!input || input.disabled) return;
        const newTier = input.value;
        if (newTier !== this.selectedPriorityTier) {
            const stepKey = this.currentStepKey;
            this.selectedPriorityTier = newTier;
            if (!this._tierAllowsManualExclusions(newTier)) {
                this.manualExclusionsEnabled = false;
                this.exclusionDefinitions = [];
                this.exclusionSelectedBySource = emptyExclusionSelectedBySource();
                this.exclusionCampaignMemberKey = '';
                this.exclusionForeignKeys = {};
                this.exclusionFieldOptionsByKey = {};
                this._exclusionFieldOptionsLoadRequested = new Set();
                this._exclusionWorkspaceInitialized = false;
            } else {
                this._ensureExclusionWorkspaceRow();
                this._ensureSegmentExclusionCatalogOnly();
                this._exclusionWorkspaceInitialized = true;
            }
            if (!this._tierAllowsOtherMarketingActivations(newTier)) {
                this.excludeOtherMarketingActivations = false;
            }
            if (!this._tierAllowsCampaignGroups(newTier)) {
                this.excludeCampaignGroups = false;
                this.excludedCampaignGroupIds = [];
            }
            this._syncWizardStepAfterTierChange(stepKey);
        }
    }

    handleOtherMarketingActivationsChange(event) {
        this.excludeOtherMarketingActivations = event.target.checked;
    }

    handleExcludeCampaignGroupsToggle(event) {
        this.excludeCampaignGroups = event.target.checked;
        if (!this.excludeCampaignGroups) {
            this.excludedCampaignGroupIds = [];
        }
    }

    handleManualExclusionsToggle(event) {
        this.manualExclusionsEnabled = event.target.checked;
        if (this.manualExclusionsEnabled) {
            this._ensureExclusionWorkspaceRow();
            this._ensureSegmentExclusionCatalogOnly();
            this._exclusionWorkspaceInitialized = true;
        } else {
            this._exclusionWorkspaceInitialized = false;
        }
    }

    handleExcludedCampaignGroupsChange(event) {
        this.excludedCampaignGroupIds = event.detail.value || [];
    }

    handleTierDetailsToggle(event) {
        event.preventDefault();
        event.stopPropagation();
        const value = event.currentTarget.dataset.value;
        if (!value) return;
        this.expandedTier = {
            ...this.expandedTier,
            [value]: !this.expandedTier[value]
        };
    }

    handleExclusionSourcePick(event) {
        const source = event.currentTarget.dataset.value;
        if (!source) return;
        this._ensureExclusionWorkspaceRow();
        const row = this._activeExclusionRow();
        if (!row) return;
        this._syncActiveRowToSelectedStore();
        const rowId = row.id;
        this.exclusionDefinitions = [this._applyExclusionCatalogsToRow({
            ...row,
            source,
            campaignPickerOpen: false,
            reportPickerOpen: false,
            segmentPickerOpen: false,
            dmoPickerOpen: false,
            dloPickerOpen: false
        })];
        if (source === 'campaign') {
            this._ensureCampaignCatalogForRow(rowId);
        } else if (source === 'report') {
            this._ensureReportCatalogForRow(rowId);
        } else if (source === 'segment') {
            this._ensureData360ExclusionCatalog().then(() => this._openSegmentPicker(rowId));
        } else if (source === 'dmo') {
            this._ensureData360ExclusionCatalog();
            this._openDmoPicker(rowId);
        } else if (source === 'dlo') {
            this._ensureData360ExclusionCatalog();
            this._openDloPicker(rowId);
        }
    }

    _scheduleDataCloudExclusionSearch(kind, rowId, searchTerm) {
        const timerKey = `${kind}-${rowId}`;
        clearTimeout(this._exclusionSearchTimers[timerKey]);
        const term = (searchTerm || '').trim();
        if (term.length < 2) {
            const patch = kind === 'dmo'
                ? { dmoOptions: [], dmoPickerOpen: true }
                : { dloOptions: [], dloPickerOpen: true };
            this._updateExclusionRow(rowId, patch);
            return;
        }
        // eslint-disable-next-line @lwc/lwc/no-async-operation
        this._exclusionSearchTimers[timerKey] = setTimeout(() => {
            searchDataCloudExclusionObjects({ kind, searchTerm: term })
                .then(rows => {
                    const options = mapDataCloudCatalogFromApex(rows);
                    const row = this.exclusionDefinitions.find(r => r.id === rowId);
                    const merged = this._mergeSelectedIntoDataCloudOptions(
                        kind === 'dmo' ? row?.selectedDmoIds : row?.selectedDloIds,
                        options
                    );
                    this._updateExclusionRow(rowId, kind === 'dmo'
                        ? { dmoOptions: merged, dmoPickerOpen: true }
                        : { dloOptions: merged, dloPickerOpen: true });
                })
                .catch(err => {
                    console.error(`Data Cloud ${kind} search failed:`, err);
                    const message = err?.body?.message || err?.message;
                    if (message) {
                        this.dispatchEvent(new ShowToastEvent({
                            title: `Data Cloud ${kind.toUpperCase()} search`,
                            message,
                            variant: 'warning'
                        }));
                    }
                    this._updateExclusionRow(rowId, kind === 'dmo'
                        ? { dmoOptions: [], dmoPickerOpen: true }
                        : { dloOptions: [], dloPickerOpen: true });
                });
        }, 400);
    }

    _mergeSelectedIntoDataCloudOptions(selectedIds, options) {
        const merged = [...(options || [])];
        const seen = new Set(merged.map(o => o.id));
        (selectedIds || []).forEach(id => {
            if (!seen.has(id)) {
                merged.push({ id, apiName: id, label: id });
                seen.add(id);
            }
        });
        return merged;
    }

    handleRemoveExclusionSelection(event) {
        const source = event.currentTarget.dataset.source;
        const recordId = event.currentTarget.dataset.recordId;
        if (!source || !recordId) return;
        this._syncActiveRowToSelectedStore();
        const next = { ...this.exclusionSelectedBySource };
        next[source] = (next[source] || []).filter(id => id !== recordId);
        this.exclusionSelectedBySource = next;
        const mapKey = exclusionMappingKey(source, recordId);
        if (this.exclusionForeignKeys[mapKey]) {
            const foreignKeys = { ...this.exclusionForeignKeys };
            delete foreignKeys[mapKey];
            this.exclusionForeignKeys = foreignKeys;
        }
        if (this.exclusionFieldOptionsByKey[mapKey]) {
            const fieldOptions = { ...this.exclusionFieldOptionsByKey };
            delete fieldOptions[mapKey];
            this.exclusionFieldOptionsByKey = fieldOptions;
        }
        this._exclusionFieldOptionsLoadRequested.delete(mapKey);
        const row = this._activeExclusionRow();
        if (row && row.source === source) {
            if (source === 'campaign') {
                row.selectedCampaignIds = [...next.campaign];
            } else if (source === 'report') {
                row.selectedReportIds = [...next.report];
            } else if (source === 'segment') {
                row.selectedSegmentIds = [...next.segment];
            } else if (source === 'dmo') {
                row.selectedDmoIds = [...next.dmo];
            } else if (source === 'dlo') {
                row.selectedDloIds = [...next.dlo];
            }
            this.exclusionDefinitions = [{ ...row }];
        }
    }

    _loadCampaignOptionsForAllRows() {
        searchSuppressionCampaigns({ searchTerm: '' })
            .then(results => {
                const campaignOptions = mapCampaignOptionsFromApex(results);
                this.exclusionCatalogs = { ...this.exclusionCatalogs, campaignOptions };
                this._applyExclusionCatalogsToAllRows();
            })
            .catch(err => console.error('Campaign exclusion catalogue load failed:', err));
    }

    _ensureCampaignCatalogForRow(rowId) {
        const catalogs = this.exclusionCatalogs || emptyExclusionCatalogs();
        if ((catalogs.campaignOptions || []).length) {
            this._updateExclusionRow(rowId, { campaignPickerOpen: true });
            return;
        }
        searchSuppressionCampaigns({ searchTerm: '' })
            .then(results => {
                const campaignOptions = mapCampaignOptionsFromApex(results);
                this.exclusionCatalogs = { ...this.exclusionCatalogs, campaignOptions };
                this.exclusionDefinitions = this.exclusionDefinitions.map(r =>
                    r.id === rowId
                        ? { ...this._applyExclusionCatalogsToRow(r), campaignPickerOpen: true }
                        : this._applyExclusionCatalogsToRow(r)
                );
            })
            .catch(err => console.error('Campaign exclusion catalogue load failed:', err));
    }

    _loadReportOptionsForAllRows() {
        searchSuppressionReports({ searchTerm: '' })
            .then(results => {
                const reportOptions = mapReportOptionsFromApex(results);
                this.exclusionCatalogs = { ...this.exclusionCatalogs, reportOptions };
                this._applyExclusionCatalogsToAllRows();
            })
            .catch(err => console.error('Report exclusion catalogue load failed:', err));
    }

    _ensureReportCatalogForRow(rowId) {
        const catalogs = this.exclusionCatalogs || emptyExclusionCatalogs();
        if ((catalogs.reportOptions || []).length) {
            this._updateExclusionRow(rowId, { reportPickerOpen: true });
            return;
        }
        searchSuppressionReports({ searchTerm: '' })
            .then(results => {
                const reportOptions = mapReportOptionsFromApex(results);
                this.exclusionCatalogs = { ...this.exclusionCatalogs, reportOptions };
                this.exclusionDefinitions = this.exclusionDefinitions.map(r =>
                    r.id === rowId
                        ? { ...this._applyExclusionCatalogsToRow(r), reportPickerOpen: true }
                        : this._applyExclusionCatalogsToRow(r)
                );
            })
            .catch(err => console.error('Report exclusion catalogue load failed:', err));
    }

    _closeAllExclusionPickers() {
        const hasOpen = (this.exclusionDefinitions || []).some(
            row => row.campaignPickerOpen || row.reportPickerOpen
                || row.segmentPickerOpen || row.dmoPickerOpen || row.dloPickerOpen
        );
        if (!hasOpen) return;
        this.exclusionDefinitions = this.exclusionDefinitions.map(row => ({
            ...row,
            campaignPickerOpen: false,
            reportPickerOpen: false,
            segmentPickerOpen: false,
            dmoPickerOpen: false,
            dloPickerOpen: false
        }));
    }

    _closeOtherExclusionPickers(rowId) {
        return (this.exclusionDefinitions || []).map(r => {
            if (r.id === rowId) return r;
            if (r.campaignPickerOpen || r.reportPickerOpen || r.segmentPickerOpen || r.dmoPickerOpen
                || r.dloPickerOpen) {
                return {
                    ...r,
                    campaignPickerOpen: false,
                    reportPickerOpen: false,
                    segmentPickerOpen: false,
                    dmoPickerOpen: false,
                    dloPickerOpen: false
                };
            }
            return r;
        });
    }

    _openSegmentPicker(rowId) {
        this.exclusionDefinitions = this._closeOtherExclusionPickers(rowId).map(r =>
            r.id === rowId ? { ...r, segmentPickerOpen: true } : r
        );
    }

    _openDmoPicker(rowId) {
        this.exclusionDefinitions = this._closeOtherExclusionPickers(rowId).map(r =>
            r.id === rowId ? { ...r, dmoPickerOpen: true } : r
        );
    }

    _openDloPicker(rowId) {
        this.exclusionDefinitions = this._closeOtherExclusionPickers(rowId).map(r =>
            r.id === rowId ? { ...r, dloPickerOpen: true } : r
        );
    }

    _updateExclusionRow(rowId, patch) {
        this.exclusionDefinitions = this.exclusionDefinitions.map(row =>
            row.id === rowId ? { ...row, ...patch } : row
        );
        this._syncActiveRowToSelectedStore();
    }

    handleCampaignPickerToggle(event) {
        event.stopPropagation();
        const rowId = event.currentTarget.dataset.rowId;
        const row = this.exclusionDefinitions.find(r => r.id === rowId);
        if (!row) return;
        const opening = !row.campaignPickerOpen;
        this.exclusionDefinitions = this._closeOtherExclusionPickers(rowId).map(r =>
            r.id === rowId
                ? { ...r, campaignPickerOpen: opening, reportPickerOpen: false, segmentPickerOpen: false, dmoPickerOpen: false, dloPickerOpen: false }
                : r
        );
        if (opening) {
            this._ensureCampaignCatalogForRow(rowId);
        }
    }

    handleCampaignPickerSearch(event) {
        event.stopPropagation();
        const rowId = event.currentTarget.dataset.rowId;
        const term = event.target.value || '';
        this._updateExclusionRow(rowId, { campaignSearchTerm: term, campaignPickerOpen: true });
    }

    handleCampaignExclusionToggle(event) {
        event.stopPropagation();
        const rowId = event.currentTarget.dataset.rowId;
        const campaignId = event.currentTarget.dataset.campaignId;
        const checked = event.target.checked;
        const row = this.exclusionDefinitions.find(r => r.id === rowId);
        if (!row || !campaignId) return;
        const selected = new Set(row.selectedCampaignIds || []);
        if (checked) {
            selected.add(campaignId);
        } else {
            selected.delete(campaignId);
        }
        const selectedCampaignIds = [...selected];
        this._updateExclusionRow(rowId, {
            selectedCampaignIds,
            value: selectedCampaignIds.join(','),
            display: buildCampaignExclusionDisplay(selectedCampaignIds, row.campaignOptions)
        });
        if (checked) {
            this._afterExclusionSelectionChange('campaign', campaignId);
        }
    }

    handleSelectAllCampaignsInGroup(event) {
        event.preventDefault();
        event.stopPropagation();
        const rowId = event.currentTarget.dataset.rowId;
        const groupKey = event.currentTarget.dataset.groupKey;
        const row = this.exclusionDefinitions.find(r => r.id === rowId);
        if (!row || !groupKey) return;
        const selected = new Set(row.selectedCampaignIds || []);
        (row.campaignOptions || []).forEach(c => {
            if (c.groupKey === groupKey) {
                selected.add(c.id);
            }
        });
        const selectedCampaignIds = [...selected];
        this._updateExclusionRow(rowId, {
            selectedCampaignIds,
            value: selectedCampaignIds.join(','),
            display: buildCampaignExclusionDisplay(selectedCampaignIds, row.campaignOptions)
        });
    }

    handleRemoveCampaignExclusionPill(event) {
        const rowId = event.currentTarget.dataset.rowId;
        const campaignId = event.currentTarget.dataset.campaignId;
        const row = this.exclusionDefinitions.find(r => r.id === rowId);
        if (!row) return;
        const selectedCampaignIds = (row.selectedCampaignIds || []).filter(id => id !== campaignId);
        this._updateExclusionRow(rowId, {
            selectedCampaignIds,
            value: selectedCampaignIds.join(','),
            display: buildCampaignExclusionDisplay(selectedCampaignIds, row.campaignOptions)
        });
    }

    handleReportPickerToggle(event) {
        event.stopPropagation();
        const rowId = event.currentTarget.dataset.rowId;
        const row = this.exclusionDefinitions.find(r => r.id === rowId);
        if (!row) return;
        const opening = !row.reportPickerOpen;
        this.exclusionDefinitions = this._closeOtherExclusionPickers(rowId).map(r =>
            r.id === rowId
                ? { ...r, reportPickerOpen: opening, campaignPickerOpen: false, segmentPickerOpen: false, dmoPickerOpen: false, dloPickerOpen: false }
                : r
        );
        if (opening) {
            this._ensureReportCatalogForRow(rowId);
        }
    }

    handleSegmentPickerToggle(event) {
        event.stopPropagation();
        const rowId = event.currentTarget.dataset.rowId;
        const row = this.exclusionDefinitions.find(r => r.id === rowId);
        if (!row) return;
        const opening = !row.segmentPickerOpen;
        if (opening) {
            this._ensureData360ExclusionCatalog().then(() => this._openSegmentPicker(rowId));
        } else {
            this._updateExclusionRow(rowId, { segmentPickerOpen: false });
        }
    }

    handleSegmentPickerSearch(event) {
        event.stopPropagation();
        const rowId = event.currentTarget.dataset.rowId;
        this._updateExclusionRow(rowId, { segmentSearchTerm: event.target.value || '', segmentPickerOpen: true });
    }

    handleSegmentExclusionToggle(event) {
        event.stopPropagation();
        const rowId = event.currentTarget.dataset.rowId;
        const segmentId = event.currentTarget.dataset.segmentId;
        const checked = event.target.checked;
        const row = this.exclusionDefinitions.find(r => r.id === rowId);
        if (!row || !segmentId) return;
        const selected = new Set(row.selectedSegmentIds || []);
        if (checked) selected.add(segmentId);
        else selected.delete(segmentId);
        const selectedSegmentIds = [...selected];
        this._updateExclusionRow(rowId, {
            selectedSegmentIds,
            value: selectedSegmentIds.join(','),
            display: buildSegmentExclusionDisplay(selectedSegmentIds, row.segmentOptions)
        });
        if (checked) {
            this._afterExclusionSelectionChange('segment', segmentId);
        }
    }

    handleRemoveSegmentExclusionPill(event) {
        const rowId = event.currentTarget.dataset.rowId;
        const segmentId = event.currentTarget.dataset.segmentId;
        const row = this.exclusionDefinitions.find(r => r.id === rowId);
        if (!row) return;
        const selectedSegmentIds = (row.selectedSegmentIds || []).filter(id => id !== segmentId);
        this._updateExclusionRow(rowId, {
            selectedSegmentIds,
            value: selectedSegmentIds.join(','),
            display: buildSegmentExclusionDisplay(selectedSegmentIds, row.segmentOptions)
        });
    }

    handleDmoPickerToggle(event) {
        event.stopPropagation();
        const rowId = event.currentTarget.dataset.rowId;
        const row = this.exclusionDefinitions.find(r => r.id === rowId);
        if (!row) return;
        const opening = !row.dmoPickerOpen;
        if (opening) {
            this._openDmoPicker(rowId);
        } else {
            this._updateExclusionRow(rowId, { dmoPickerOpen: false });
        }
    }

    handleDmoPickerSearch(event) {
        event.stopPropagation();
        const rowId = event.currentTarget.dataset.rowId;
        const term = event.target.value || '';
        this._updateExclusionRow(rowId, { dmoSearchTerm: term, dmoPickerOpen: true });
        this._scheduleDataCloudExclusionSearch('dmo', rowId, term);
    }

    handleDmoExclusionToggle(event) {
        event.stopPropagation();
        const rowId = event.currentTarget.dataset.rowId;
        const dmoId = event.currentTarget.dataset.dmoId;
        const checked = event.target.checked;
        const row = this.exclusionDefinitions.find(r => r.id === rowId);
        if (!row || !dmoId) return;
        const selected = new Set(row.selectedDmoIds || []);
        if (checked) selected.add(dmoId);
        else selected.delete(dmoId);
        const selectedDmoIds = [...selected];
        this._updateExclusionRow(rowId, {
            selectedDmoIds,
            value: selectedDmoIds.join(','),
            display: buildDataCloudCatalogExclusionDisplay(selectedDmoIds, row.dmoOptions)
        });
        if (checked) {
            this._afterExclusionSelectionChange('dmo', dmoId);
        }
    }

    handleRemoveDmoExclusionPill(event) {
        const rowId = event.currentTarget.dataset.rowId;
        const dmoId = event.currentTarget.dataset.dmoId;
        const row = this.exclusionDefinitions.find(r => r.id === rowId);
        if (!row) return;
        const selectedDmoIds = (row.selectedDmoIds || []).filter(id => id !== dmoId);
        this._updateExclusionRow(rowId, {
            selectedDmoIds,
            value: selectedDmoIds.join(','),
            display: buildDataCloudCatalogExclusionDisplay(selectedDmoIds, row.dmoOptions)
        });
    }

    handleDloPickerToggle(event) {
        event.stopPropagation();
        const rowId = event.currentTarget.dataset.rowId;
        const row = this.exclusionDefinitions.find(r => r.id === rowId);
        if (!row) return;
        const opening = !row.dloPickerOpen;
        if (opening) {
            this._openDloPicker(rowId);
        } else {
            this._updateExclusionRow(rowId, { dloPickerOpen: false });
        }
    }

    handleDloPickerSearch(event) {
        event.stopPropagation();
        const rowId = event.currentTarget.dataset.rowId;
        const term = event.target.value || '';
        this._updateExclusionRow(rowId, { dloSearchTerm: term, dloPickerOpen: true });
        this._scheduleDataCloudExclusionSearch('dlo', rowId, term);
    }

    handleDloExclusionToggle(event) {
        event.stopPropagation();
        const rowId = event.currentTarget.dataset.rowId;
        const dloId = event.currentTarget.dataset.dloId;
        const checked = event.target.checked;
        const row = this.exclusionDefinitions.find(r => r.id === rowId);
        if (!row || !dloId) return;
        const selected = new Set(row.selectedDloIds || []);
        if (checked) selected.add(dloId);
        else selected.delete(dloId);
        const selectedDloIds = [...selected];
        this._updateExclusionRow(rowId, {
            selectedDloIds,
            value: selectedDloIds.join(','),
            display: buildDataCloudCatalogExclusionDisplay(selectedDloIds, row.dloOptions)
        });
        if (checked) {
            this._afterExclusionSelectionChange('dlo', dloId);
        }
    }

    handleRemoveDloExclusionPill(event) {
        const rowId = event.currentTarget.dataset.rowId;
        const dloId = event.currentTarget.dataset.dloId;
        const row = this.exclusionDefinitions.find(r => r.id === rowId);
        if (!row) return;
        const selectedDloIds = (row.selectedDloIds || []).filter(id => id !== dloId);
        this._updateExclusionRow(rowId, {
            selectedDloIds,
            value: selectedDloIds.join(','),
            display: buildDataCloudCatalogExclusionDisplay(selectedDloIds, row.dloOptions)
        });
    }

    handleReportPickerSearch(event) {
        event.stopPropagation();
        const rowId = event.currentTarget.dataset.rowId;
        const term = event.target.value || '';
        this._updateExclusionRow(rowId, { reportSearchTerm: term, reportPickerOpen: true });
    }

    handleReportExclusionToggle(event) {
        event.stopPropagation();
        const rowId = event.currentTarget.dataset.rowId;
        const reportId = event.currentTarget.dataset.reportId;
        const checked = event.target.checked;
        const row = this.exclusionDefinitions.find(r => r.id === rowId);
        if (!row || !reportId) return;
        const selected = new Set(row.selectedReportIds || []);
        if (checked) {
            selected.add(reportId);
        } else {
            selected.delete(reportId);
        }
        const selectedReportIds = [...selected];
        this._updateExclusionRow(rowId, {
            selectedReportIds,
            value: selectedReportIds.join(','),
            display: buildReportExclusionDisplay(selectedReportIds, row.reportOptions)
        });
        if (checked) {
            this._afterExclusionSelectionChange('report', reportId);
        }
    }

    handleRemoveReportExclusionPill(event) {
        const rowId = event.currentTarget.dataset.rowId;
        const reportId = event.currentTarget.dataset.reportId;
        const row = this.exclusionDefinitions.find(r => r.id === rowId);
        if (!row) return;
        const selectedReportIds = (row.selectedReportIds || []).filter(id => id !== reportId);
        this._updateExclusionRow(rowId, {
            selectedReportIds,
            value: selectedReportIds.join(','),
            display: buildReportExclusionDisplay(selectedReportIds, row.reportOptions)
        });
    }

    handleExclusionLookupSelect(event) {
        const rowId = event.target.dataset.rowId;
        const value = event.detail.value;
        const row = this.exclusionDefinitions.find(r => r.id === rowId);
        if (row?.source === 'campaign' || row?.source === 'report'
            || row?.source === 'segment' || row?.source === 'dmo' || row?.source === 'dlo') {
            return;
        }
        let display = value;
        const opt = (row.lookupOptions || []).find(o => o.value === value);
        display = opt ? opt.label : value;
        this.exclusionDefinitions = this.exclusionDefinitions.map(r =>
            r.id === rowId ? { ...r, value, display } : r
        );
    }

    handleScoringConfigurationMethodChange(event) {
        this.scoringConfigurationMethod = event.detail.value;
        if (this.scoringConfigurationMethod === 'apriori') {
            this.loadAprioriContextFromState();
        }
    }

    _clampAprioriScore(raw) {
        const next = Number(raw);
        if (Number.isNaN(next)) {
            return null;
        }
        return Math.min(1000, Math.max(0, Math.round(next)));
    }

    _queueAprioriScoreCommit(clamped) {
        this.aprioriScore = clamped;
        clearTimeout(this._aprioriScoreCommitTimer);
        // eslint-disable-next-line @lwc/lwc/no-async-operation
        this._aprioriScoreCommitTimer = setTimeout(() => {
            this.finalizeAprioriScoreSelection(clamped);
        }, 400);
    }

    handleAprioriRangeInput(event) {
        const clamped = this._clampAprioriScore(event.target.value);
        if (clamped === null) {
            return;
        }
        this.aprioriScoreDraft = String(clamped);
        this._queueAprioriScoreCommit(clamped);
    }

    handleAprioriValueEditStart() {
        this.aprioriScoreDraft = String(this.aprioriScore);
        this.aprioriScoreValueEditing = true;
    }

    handleAprioriValueInput(event) {
        const clamped = this._clampAprioriScore(event.target.value);
        if (clamped === null) {
            this.aprioriScoreDraft = event.target.value;
            return;
        }
        this.aprioriScoreDraft = String(clamped);
        this._queueAprioriScoreCommit(clamped);
    }

    handleAprioriValueInputCommit() {
        const clamped = this._clampAprioriScore(this.aprioriScoreDraft);
        if (clamped !== null) {
            this.aprioriScore = clamped;
            this.aprioriScoreDraft = String(clamped);
            this.finalizeAprioriScoreSelection(clamped);
        }
        this.aprioriScoreValueEditing = false;
    }

    handleAprioriValueInputKeydown(event) {
        if (event.key === 'Enter') {
            event.preventDefault();
            this.handleAprioriValueInputCommit();
        } else if (event.key === 'Escape') {
            this.aprioriScoreDraft = String(this.aprioriScore);
            this.aprioriScoreValueEditing = false;
        }
    }

    finalizeAprioriScoreSelection(clamped) {
        const baseline = this.aprioriBaselineScore;
        const needsSharedScoreConfirm = this.aprioriHasSharedState
            && baseline !== null
            && baseline !== undefined
            && clamped !== baseline
            && !this.aprioriChangeConfirmed;
        if (!needsSharedScoreConfirm) {
            this.showAprioriChangePopover = false;
            this.pendingAprioriScore = null;
            return;
        }
        this.pendingAprioriScore = clamped;
        this.showAprioriChangePopover = true;
    }

    handleAprioriPopoverConfirm() {
        if (this.pendingAprioriScore !== null && this.pendingAprioriScore !== undefined) {
            this.aprioriScore = this.pendingAprioriScore;
        }
        this.aprioriChangeConfirmed = true;
        this.showAprioriChangePopover = false;
        this.pendingAprioriScore = null;
    }

    handleAprioriPopoverCancel() {
        this.aprioriScore = this.aprioriBaselineScore;
        this.aprioriScoreDraft = String(this.aprioriBaselineScore ?? this.aprioriScore);
        this.aprioriScoreValueEditing = false;
        this.aprioriSliderResetKey += 1;
        this.showAprioriChangePopover = false;
        this.pendingAprioriScore = null;
    }

    get aprioriPopoverPendingScoreLabel() {
        if (this.pendingAprioriScore === null || this.pendingAprioriScore === undefined) {
            return '';
        }
        return String(this.pendingAprioriScore);
    }

    get aprioriProductFamilyIds() {
        if (!this.isOfferingProductFamily) {
            return [];
        }
        return this.productFamilyOptions.filter(o => o.checked).map(o => o.value);
    }

    get aprioriContextReady() {
        return !!this.selectedTopicId && this.aprioriProductFamilyIds.length > 0;
    }

    loadAprioriContextFromState() {
        if (!this.isAprioriScoreConfiguration || !this.aprioriContextReady) {
            this._resetAprioriSharedStateFlags(false);
            return;
        }
        getAprioriContext({
            topicId: this.selectedTopicId,
            productFamilyIds: this.aprioriProductFamilyIds
        })
            .then(result => {
                this.aprioriHasMixedSharedScores = !!result?.hasMixedScores;
                this.aprioriHasSharedState = !!result?.hasExistingState;
                this.aprioriChangeConfirmed = false;
                this.aprioriSourceCampaignName = result?.sourceCampaignName || '';
                this.aprioriLiveSince = result?.liveSince ?? null;
                if (this.aprioriHasMixedSharedScores) {
                    this.aprioriBaselineScore = null;
                    return;
                }
                if (this.aprioriHasSharedState && result.suggestedScore !== null && result.suggestedScore !== undefined) {
                    this.aprioriBaselineScore = Number(result.suggestedScore);
                    const keepOwnScore = !!this._ownAprioriPairKey
                        && this._ownAprioriPairKey === this._aprioriPairKey(this.selectedTopicId, this.aprioriProductFamilyIds);
                    if (!keepOwnScore) {
                        this.aprioriScore = this.aprioriBaselineScore;
                    }
                } else {
                    this.aprioriBaselineScore = null;
                }
            })
            .catch(err => {
                console.error('Apriori context load failed:', err);
                this._resetAprioriSharedStateFlags(false);
            });
    }

    _aprioriPairKey(topicId, productFamilyIds) {
        return `${topicId || ''}|${[...(productFamilyIds || [])].sort().join(',')}`;
    }

    _resetAprioriSharedStateFlags(resetScore) {
        this.aprioriSourceCampaignName = '';
        this.aprioriLiveSince = null;
        this.aprioriHasSharedState = false;
        this.aprioriHasMixedSharedScores = false;
        this.aprioriBaselineScore = null;
        this.aprioriChangeConfirmed = false;
        if (resetScore) {
            this.aprioriScore = 500;
        }
    }

    handleScoringModelChange(event) {
        this.selectedScoringModelId = event.detail.value;
        const opt = this.scoringModelOptions.find(o => o.value === this.selectedScoringModelId);
        this.selectedScoringModelName = opt ? opt.label : '';
    }

    handleSelectAllChange(event) {
        this.selectAllChecked = event.target.checked;
        this.channels = this.channels.map(c => ({
            ...c,
            checked: c.disabled ? c.checked : this.selectAllChecked
        }));
        this.channelGroups = this.channelGroups.map(group => ({
            ...group,
            items: group.items.map(ch => ({
                ...ch,
                active: ch.disabled ? ch.active : this.selectAllChecked,
                buttonClass: ch.disabled
                    ? 'slds-button slds-button_neutral channel-btn channel-btn-disabled'
                    : (this.selectAllChecked ? 'slds-button slds-button_neutral channel-btn channel-btn-active' : 'slds-button slds-button_neutral channel-btn channel-btn-inactive'),
                iconClass: !ch.disabled && this.selectAllChecked ? 'channel-icon-active' : 'channel-icon-inactive'
            }))
        }));
    }

    handleChannelTileToggle(event) {
        const val = event.currentTarget.dataset.value;
        const current = this.channels.find(c => c.value === val);
        if (!current || current.disabled) return;
        this.channelGroups = this.channelGroups.map(group => ({
            ...group,
            items: group.items.map(ch => {
                if (ch.value === val) {
                    const newActive = !ch.active;
                    return {
                        ...ch,
                        active: newActive,
                        buttonClass: newActive ? 'slds-button slds-button_neutral channel-btn channel-btn-active' : 'slds-button slds-button_neutral channel-btn channel-btn-inactive',
                        iconClass: newActive ? 'channel-icon-active' : 'channel-icon-inactive'
                    };
                }
                return ch;
            })
        }));
        this.channels = this.channels.map(c => c.value === val ? { ...c, checked: !c.checked } : c);
        const enabledChannels = this.channels.filter(c => !c.disabled);
        this.selectAllChecked = enabledChannels.length > 0 && enabledChannels.every(c => c.checked);
    }

    handleChannelChange(event) {
        const val = event.target.dataset.value;
        const channel = this.channels.find(c => c.value === val);
        if (!channel || channel.disabled) return;
        this.channels = this.channels.map(c => c.value === val ? { ...c, checked: event.target.checked } : c);
        const enabledChannels = this.channels.filter(c => !c.disabled);
        this.selectAllChecked = enabledChannels.length > 0 && enabledChannels.every(c => c.checked);
    }

    // --- WIZARD STEP NAVIGATION ---
    // Priority & Exclusions lives on step 1. Scoring applies only when tier number > 3.
    get isScoringStepRequired() {
        const tier = this.selectedTierRecord;
        if (!tier || tier.Tier_Number__c == null) {
            return false;
        }
        const tierNum = Number(tier.Tier_Number__c);
        return !Number.isNaN(tierNum) && tierNum > 3;
    }

    get wizardStepData() {
        const steps = [
            { label: 'Campaign Properties', value: 1, key: 'properties' },
            { label: 'Topic & Offering', value: 2, key: 'topic' },
            { label: 'Channels & Copy', value: 3, key: 'copy' }
        ];
        let nextValue = 4;
        if (this.isScoringStepRequired) {
            steps.push({ label: 'Scoring', value: nextValue, key: 'scoring' });
            nextValue += 1;
        }
        steps.push({ label: 'Summary', value: nextValue, key: 'summary' });
        return steps;
    }

    get currentStepKey() {
        const match = this.wizardStepData.find(step => step.value === this.currentStep);
        return match ? match.key : '';
    }

    get maxWizardStep() {
        const steps = this.wizardStepData;
        return steps.length ? steps[steps.length - 1].value : 1;
    }

    _syncWizardStepAfterTierChange(preserveKey) {
        if (!preserveKey) {
            return;
        }
        const next = this.wizardStepData.find(step => step.key === preserveKey);
        if (next) {
            this.currentStep = next.value;
            return;
        }
        if (preserveKey === 'scoring') {
            const summary = this.wizardStepData.find(step => step.key === 'summary');
            if (summary) {
                this.currentStep = summary.value;
            }
        }
    }

    /**
     * lightning-progress-indicator current-step must match a progress-step value (string).
     * @see https://developer.salesforce.com/docs/platform/lightning-component-reference/guide/lightning-progress-step.html
     */
    get wizardSteps() {
        return this.wizardStepData.map(step => ({
            ...step,
            progressValue: String(step.value)
        }));
    }

    get wizardCurrentStepValue() {
        return String(this.currentStep);
    }

    get isStep1() { return this.currentStep === 1; }
    get isStep2() { return this.currentStep === 2; }
    get isStep3() { return this.currentStep === 3; }
    get isStep4() { return this.currentStepKey === 'scoring'; }
    get isStep5() { return this.currentStepKey === 'summary'; }
    get isLastStep() { return this.currentStep === this.maxWizardStep; }
    get showBackButton() { return this.currentStep > 1; }
    get showNextButton() { return this.currentStep < this.maxWizardStep; }

    get pfSectionChevron() {
        return this.isProductFamilySectionOpen ? 'utility:chevrondown' : 'utility:chevronright';
    }

    get fonSectionChevron() {
        return this.isFonSectionOpen ? 'utility:chevrondown' : 'utility:chevronright';
    }

    get pfSectionClass() {
        return `slds-section ${this.isProductFamilySectionOpen ? 'slds-is-open' : ''}`;
    }

    get fonSectionClass() {
        return `slds-section ${this.isFonSectionOpen ? 'slds-is-open' : ''}`;
    }

    // --- SUMMARY GETTERS ---
    get summaryChannels() {
        const enabled = (this.activeCopyChannelTypes || []).filter(type => this._isCopyChannelTypeEnabled(type));
        if (!enabled.length) return 'None';
        return enabled.join(', ');
    }

    get summaryOfferingItems() {
        if (this.isOfferingProductFamily) {
            const selected = this.productFamilyOptions.filter(o => o.checked);
            if (selected.length === this.productFamilyOptions.length) return `All Product Families (${selected.length})`;
            if (selected.length === 0) return 'None';
            if (selected.length <= 5) return selected.map(o => o.label).join(', ');
            return `${selected.length} Product Families selected`;
        }
        const selected = this.familyOfNeedsOptions.filter(o => o.checked);
        if (selected.length === this.familyOfNeedsOptions.length) return `All Families of Needs (${selected.length})`;
        if (selected.length === 0) return 'None';
        if (selected.length <= 5) return selected.map(o => o.label).join(', ');
        return `${selected.length} Families of Needs selected`;
    }

    get exclusionSourceOptions() {
        return EXCLUSION_SOURCE_OPTIONS;
    }

    get exclusionWorkspaceRows() {
        return this.exclusionDefinitionRows;
    }

    get exclusionActiveCatalogHint() {
        const row = this._activeExclusionRow();
        if (!row) return '';
        if (row.source === 'segment') return this.exclusionCatalogHints.segment || '';
        return '';
    }

    get exclusionDmoInfoMessage() {
        const row = this._activeExclusionRow();
        if (!row || row.source !== 'dmo') return '';
        return this.exclusionCatalogHints.dmo
            || 'Search Profile DMOs by label or API name (minimum 2 characters). Engagement and other categories are excluded.';
    }

    get exclusionDloInfoMessage() {
        const row = this._activeExclusionRow();
        if (!row || row.source !== 'dlo') return '';
        return this.exclusionCatalogHints.dlo
            || 'Search Profile DLOs by label or API name (minimum 2 characters). Engagement and other categories are excluded.';
    }

    get exclusionHasSelectedRecords() {
        return this._countSelectedExclusions() > 0;
    }

    get exclusionSummaryListItems() {
        const selected = this.exclusionSelectedBySource || emptyExclusionSelectedBySource();
        const items = [];
        EXCLUSION_SOURCE_OPTIONS.forEach(opt => {
            (selected[opt.value] || []).forEach(recordId => {
                const mapKey = exclusionMappingKey(opt.value, recordId);
                const foreignKeyColumn = this.exclusionForeignKeys[mapKey] || '';
                const fieldOptions = this.exclusionFieldOptionsByKey[mapKey] || [];
                const mapped = isExclusionRowMappingComplete(this.exclusionCampaignMemberKey, foreignKeyColumn);
                items.push({
                    key: mapKey,
                    source: opt.value,
                    recordId,
                    icon: opt.icon,
                    sourceName: this._displayLabelForExclusionRecord(opt.value, recordId),
                    foreignKeyColumn,
                    fieldOptions,
                    hasFieldOptions: fieldOptions.length > 0,
                    mapped,
                    rowClass: mapped
                        ? 'exclusion-summary-row exclusion-summary-row--mapped'
                        : 'exclusion-summary-row exclusion-summary-row--pending'
                });
            });
        });
        return items;
    }

    get exclusionDefinitionRows() {
        return (this.exclusionDefinitions || []).map((row) => {
            const base = {
                ...row,
                isCampaign: row.source === 'campaign',
                isReport: row.source === 'report',
                isSegment: row.source === 'segment',
                isDmo: row.source === 'dmo',
                isDlo: row.source === 'dlo',
                exclusionSourceOptions: buildExclusionSourcePickerOptions(row.source)
            };
            if (row.source === 'report') {
                const term = (row.reportSearchTerm || '').trim().toLowerCase();
                const options = (row.reportOptions && row.reportOptions.length)
                    ? row.reportOptions
                    : this._catalogOptionsForSource('report');
                const filtered = options.filter(r => {
                    if (!term) return true;
                    return (r.name || '').toLowerCase().includes(term)
                        || (r.format || '').toLowerCase().includes(term);
                });
                const selectedSet = new Set(row.selectedReportIds || []);
                const filteredReportPickerRows = filtered.map(r => ({
                    id: r.id,
                    name: r.name,
                    metaLine: r.format || '',
                    isSelected: selectedSet.has(r.id)
                }));
                const selectedReportPills = (row.selectedReportIds || []).map(id => {
                    const match = options.find(o => o.id === id);
                    return { id, label: match ? reportDisplayLabel(match) : id };
                });
                return {
                    ...base,
                    reportPickerContainerClass: `custom-dropdown-container exclusion-multi-picker exclusion-report-picker ${row.reportPickerOpen ? 'slds-is-open' : ''}`,
                    filteredReportPickerRows,
                    selectedReportPills,
                    hasSelectedReports: selectedReportPills.length > 0
                };
            }
            if (row.source === 'segment') {
                const term = (row.segmentSearchTerm || '').trim().toLowerCase();
                const options = (row.segmentOptions && row.segmentOptions.length)
                    ? row.segmentOptions
                    : this._catalogOptionsForSource('segment');
                const filtered = options.filter(s => {
                    if (!term) return true;
                    return (s.name || '').toLowerCase().includes(term)
                        || (s.status || '').toLowerCase().includes(term);
                });
                const selectedSet = new Set(row.selectedSegmentIds || []);
                const filteredSegmentPickerRows = filtered.map(s => ({
                    id: s.id,
                    name: s.name,
                    metaLine: s.status || '',
                    isSelected: selectedSet.has(s.id)
                }));
                const selectedSegmentPills = (row.selectedSegmentIds || []).map(id => {
                    const match = options.find(o => o.id === id);
                    return { id, label: match ? segmentDisplayLabel(match) : id };
                });
                return {
                    ...base,
                    segmentPickerContainerClass: `custom-dropdown-container exclusion-multi-picker exclusion-segment-picker ${row.segmentPickerOpen ? 'slds-is-open' : ''}`,
                    filteredSegmentPickerRows,
                    selectedSegmentPills,
                    hasSelectedSegments: selectedSegmentPills.length > 0
                };
            }
            if (row.source === 'dmo') {
                const term = (row.dmoSearchTerm || '').trim().toLowerCase();
                const options = this._mergeSelectedIntoDataCloudOptions(
                    row.selectedDmoIds,
                    row.dmoOptions || []
                );
                const filtered = options.filter(d => {
                    if (!term) return true;
                    return (d.label || '').toLowerCase().includes(term)
                        || (d.apiName || '').toLowerCase().includes(term);
                });
                const selectedSet = new Set(row.selectedDmoIds || []);
                const filteredDmoPickerRows = filtered.map(d => ({
                    id: d.id,
                    name: d.label || d.apiName,
                    metaLine: d.apiName || '',
                    isSelected: selectedSet.has(d.id)
                }));
                const selectedDmoPills = (row.selectedDmoIds || []).map(id => {
                    const match = options.find(o => o.id === id);
                    return { id, label: match ? dataCloudCatalogDisplayLabel(match) : id };
                });
                return {
                    ...base,
                    dmoPickerContainerClass: `custom-dropdown-container exclusion-multi-picker exclusion-dmo-picker ${row.dmoPickerOpen ? 'slds-is-open' : ''}`,
                    filteredDmoPickerRows,
                    selectedDmoPills,
                    hasSelectedDmos: selectedDmoPills.length > 0
                };
            }
            if (row.source === 'dlo') {
                const term = (row.dloSearchTerm || '').trim().toLowerCase();
                const options = this._mergeSelectedIntoDataCloudOptions(
                    row.selectedDloIds,
                    row.dloOptions || []
                );
                const filtered = options.filter(d => {
                    if (!term) return true;
                    return (d.label || '').toLowerCase().includes(term)
                        || (d.apiName || '').toLowerCase().includes(term);
                });
                const selectedSet = new Set(row.selectedDloIds || []);
                const filteredDloPickerRows = filtered.map(d => ({
                    id: d.id,
                    name: d.label || d.apiName,
                    metaLine: d.apiName || '',
                    isSelected: selectedSet.has(d.id)
                }));
                const selectedDloPills = (row.selectedDloIds || []).map(id => {
                    const match = options.find(o => o.id === id);
                    return { id, label: match ? dataCloudCatalogDisplayLabel(match) : id };
                });
                return {
                    ...base,
                    dloPickerContainerClass: `custom-dropdown-container exclusion-multi-picker exclusion-dlo-picker ${row.dloPickerOpen ? 'slds-is-open' : ''}`,
                    filteredDloPickerRows,
                    selectedDloPills,
                    hasSelectedDlos: selectedDloPills.length > 0
                };
            }
            if (row.source !== 'campaign') {
                return base;
            }
            const term = (row.campaignSearchTerm || '').trim().toLowerCase();
            const options = (row.campaignOptions && row.campaignOptions.length)
                ? row.campaignOptions
                : this._catalogOptionsForSource('campaign');
            const filtered = options.filter(c => {
                if (!term) return true;
                return (c.name || '').toLowerCase().includes(term)
                    || (c.status || '').toLowerCase().includes(term)
                    || (c.groupName || '').toLowerCase().includes(term);
            });
            const selectedSet = new Set(row.selectedCampaignIds || []);
            const filteredCampaignPickerRows = filtered.map(c => ({
                id: c.id,
                name: c.name,
                metaLine: campaignMetaLine(c.status, c.groupName),
                groupKey: c.groupKey,
                isSelected: selectedSet.has(c.id),
                showGroupAction: !!c.groupKey
            }));
            const selectedCampaignPills = (row.selectedCampaignIds || []).map(id => {
                const match = options.find(o => o.id === id);
                return {
                    id,
                    label: match ? campaignDisplayLabel(match) : id
                };
            });
            return {
                ...base,
                campaignPickerContainerClass: `custom-dropdown-container exclusion-multi-picker exclusion-campaign-picker ${row.campaignPickerOpen ? 'slds-is-open' : ''}`,
                filteredCampaignPickerRows,
                selectedCampaignPills,
                hasSelectedCampaigns: selectedCampaignPills.length > 0,
                campaignPickerSummary: selectedCampaignPills.length
                    ? `${selectedCampaignPills.length} campaign(s) selected`
                    : 'Select campaigns...'
            };
        });
    }

    get summaryExclusionsLabel() {
        const parts = [];
        if (this.showOtherMarketingActivationsOption && this.excludeOtherMarketingActivations) {
            parts.push('Other Marketing');
        }
        if (this.showCampaignGroupsExclusionOption && this.excludeCampaignGroups) {
            const labels = (this.excludedCampaignGroupIds || [])
                .map(id => this._campaignGroupDictionaryLabel(id))
                .filter(Boolean);
            parts.push(labels.length
                ? `Campaign Groups: ${labels.join(', ')}`
                : 'Campaign Groups');
        }
        const defs = this._serializeExclusionDefinitions();
        if (defs.length) {
            parts.push(...defs.map(d => {
                const sourceLabel = EXCLUSION_SOURCE_OPTIONS.find(o => o.value === d.source)?.label || d.source;
                return `${sourceLabel}: ${d.display || d.value}`;
            }));
        }
        return parts.join('; ');
    }

    get summaryAprioriScore() {
        return this.isValidScoreValue(this.aprioriScore) ? String(this.aprioriScore) : 'Not set';
    }

    get summaryScoringModel() {
        return this.selectedScoringModelName || 'Not set';
    }

    get summaryScoringMethod() {
        if (this.scoringConfigurationMethod === 'apriori') {
            return 'Provide Apriori Score';
        }
        return 'Assign Scoring Model';
    }

    get isScoringModelConfiguration() {
        return this.scoringConfigurationMethod === 'model';
    }

    get isAprioriScoreConfiguration() {
        return this.scoringConfigurationMethod === 'apriori';
    }

    get showAprioriSummaryChangeAlert() {
        if (!this.isAprioriScoreConfiguration || !this.isScoringStepRequired) {
            return false;
        }
        const baseline = this.aprioriBaselineScore;
        if (!this.aprioriHasSharedState || baseline === null || baseline === undefined) {
            return false;
        }
        return this.aprioriScore !== baseline;
    }

    get aprioriSummaryChangeAlertMessage() {
        return aprioriChangeAlertMessage(
            this.aprioriBaselineScore,
            this.aprioriScore,
            this.aprioriSourceCampaignName,
            this.aprioriLiveSince
        );
    }

    get aprioriSharedStateHint() {
        return aprioriSharedStateHint({
            hasMixedScores: this.aprioriHasMixedSharedScores,
            hasSharedState: this.aprioriHasSharedState,
            baselineScore: this.aprioriBaselineScore
        });
    }

    get scoringContentBoxClass() {
        const base = 'scoring-content-box slds-m-top_medium';
        return this.isAprioriScoreConfiguration ? `${base} scoring-content-box--apriori` : base;
    }

    get aprioriHintAlertClass() {
        const tone = this.aprioriHasMixedSharedScores ? 'slds-alert_warning' : 'slds-alert_info';
        return `preview-panel__help slds-notify slds-notify_alert ${tone} slds-m-bottom_small`;
    }

    get aprioriSliderTrackFillStyle() {
        const score = this._clampAprioriScore(this.aprioriScore);
        const pct = score === null ? 0 : (score / 1000) * 100;
        return `width: ${pct}%`;
    }

    get scoringConfigurationOptions() {
        return [
            { label: 'Assign Scoring Model', value: 'model' },
            { label: 'Provide Apriori Score', value: 'apriori' }
        ];
    }

    get hasSelectedChannel() {
        return (this.activeCopyChannelTypes || []).some(type => this._isCopyChannelTypeEnabled(type));
    }

    get hasOfferingSelection() {
        if (this.isOfferingProductFamily) {
            return this.productFamilyOptions.some(opt => opt.checked);
        }
        if (this.isOfferingFamilyOfNeeds) {
            return this.familyOfNeedsOptions.some(opt => opt.checked);
        }
        return false;
    }

    isValidScoreValue(raw) {
        if (raw === '' || raw === null || raw === undefined) {
            return false;
        }
        const val = Number(raw);
        return Number.isInteger(val) && val >= 0 && val <= 1000;
    }

    get isAlwaysOnActivation() {
        const key = (this.parentActivationType || '').toLowerCase().replace(/[^a-z0-9]/g, '');
        return key === 'alwayson';
    }

    get isTriggeredActivation() {
        const key = (this.parentActivationType || '').toLowerCase().replace(/[^a-z0-9]/g, '');
        return key === 'triggered';
    }

    get isOneOffActivation() {
        const key = (this.parentActivationType || '').toLowerCase().replace(/[^a-z0-9]/g, '');
        return key === 'oneoff';
    }

    get isBatchEventsCampaignGroup() {
        if (!this.selectedCampaignGroupId && !this.selectedCampaignGroupName) {
            return false;
        }
        return normalizeDictionaryLookupKey(this._selectedCampaignGroupLabel()) === BATCH_EVENTS_GROUP_KEY;
    }

    /** Timing Evaluation Type from the selected Campaign Group, when the dictionary defines one. */
    get timingEvaluationType() {
        return this.selectedCampaignGroup?.timing || '';
    }

    get showCampaignDurationField() {
        if (this.timingEvaluationType) {
            return this.timingEvaluationType === 'Duration';
        }
        return (this.isAlwaysOnActivation || this.isOneOffActivation)
            && !this.showEventValidityWindowField;
    }

    get showEventValidityWindowField() {
        if (this.timingEvaluationType) {
            return this.timingEvaluationType === 'Validity';
        }
        return this.isTriggeredActivation || this.isBatchEventsCampaignGroup;
    }

    get hasValidActiveWindow() {
        if (!this.activeFrom || !this.activeTo) {
            return false;
        }
        const fromMs = new Date(this.activeFrom).getTime();
        const toMs = new Date(this.activeTo).getTime();
        if (Number.isNaN(fromMs) || Number.isNaN(toMs)) {
            return false;
        }
        return toMs >= fromMs;
    }

    _issue(id, message) {
        return { id, message };
    }

    get basicPropertiesActivationIssues() {
        const issues = [];
        if (!this.parentActivationType) {
            issues.push(this._issue('activation-type', 'Select an activation type.'));
        }
        if (!this.selectedLocaleId) {
            issues.push(this._issue('locale', 'Select a locale.'));
        }
        if (!this.campaignName || this.campaignName.trim() === '') {
            issues.push(this._issue('campaign-name', 'Enter a campaign name.'));
        }
        if (!this.activeFrom) {
            issues.push(this._issue('active-from', 'Set Active From.'));
        }
        if (!this.activeTo) {
            issues.push(this._issue('active-to', 'Set Active To.'));
        }
        if (this.activeFrom && this.activeTo && !this.hasValidActiveWindow) {
            issues.push(this._issue('active-window', 'Active To must be on or after Active From.'));
        }
        const groupIssue = this.campaignGroupGate.issue;
        if (groupIssue) {
            issues.push(this._issue(groupIssue.id, groupIssue.message));
        }
        if (this.showCampaignDurationField) {
            const days = Number(this.campaignDurationDays);
            if (!this.campaignDurationDays || !Number.isInteger(days) || days < 1) {
                issues.push(this._issue('duration', 'Enter Duration (Days).'));
            }
        }
        if (this.showEventValidityWindowField) {
            const days = Number(this.eventValidityWindowDays);
            if (!this.eventValidityWindowDays || !Number.isInteger(days) || days < 1) {
                issues.push(this._issue('event-validity', 'Enter Validity (Days).'));
            }
        }
        return issues;
    }

    get priorityActivationIssues() {
        const issues = [];
        if (!this.selectedPriorityTier) {
            issues.push(this._issue('priority-tier', 'Assign a priority tier.'));
        }
        return issues;
    }

    get channelsActivationIssues() {
        const issues = [];
        if (!this.hasSelectedChannel) {
            issues.push(this._issue('channels', 'Enable at least one channel on Channels & Copy.'));
        }
        return issues;
    }

    get topicOfferingActivationIssues() {
        const issues = [];
        if (!this.selectedTopicId && (!this.topicName || this.topicName.trim() === '')) {
            issues.push(this._issue('topic', 'Choose a topic name.'));
        }
        if (!this.selectedOfferingType) {
            issues.push(this._issue('offering-type', 'Select an offering type.'));
        }
        return issues;
    }

    get copyAssignmentActivationIssues() {
        const issues = [];
        if (!this.hasSelectedChannel) {
            issues.push(this._issue('channels', 'Enable at least one channel for copy assignment.'));
            return issues;
        }
        if (!this.selectedCopyVariantIds || this.selectedCopyVariantIds.length === 0) {
            issues.push(this._issue('copy', 'Assign at least one message variant (any channel).'));
        }
        return issues;
    }

    get scoringActivationIssues() {
        if (!this.isScoringStepRequired) {
            return [];
        }
        const issues = [];
        if (this.scoringConfigurationMethod === 'model') {
            if (!this.selectedScoringModelId) {
                issues.push(this._issue('scoring-model', 'Select a scoring model.'));
            }
        } else {
            if (!this.isOfferingProductFamily || this.aprioriProductFamilyIds.length === 0) {
                issues.push(this._issue('apriori-pf', 'Select at least one Product Family for apriori scoring.'));
            }
            if (!this.selectedTopicId) {
                issues.push(this._issue('apriori-topic', 'Select a Topic for apriori scoring.'));
            }
            if (this.aprioriHasMixedSharedScores) {
                issues.push(this._issue('apriori-mixed', 'Selected product families have different shared apriori scores. Align states before continuing.'));
            }
            if (!this.isValidScoreValue(this.aprioriScore)) {
                issues.push(this._issue('apriori-score', 'Set an apriori score between 0 and 1000.'));
            }
        }
        return issues;
    }

    _summarySectionState(issues) {
        const isValid = !issues || issues.length === 0;
        return {
            isValid,
            issues: issues || [],
            sectionClass: isValid
                ? 'summary-section summary-section--valid'
                : 'summary-section summary-section--invalid'
        };
    }

    get basicPropertiesSummaryState() {
        return this._summarySectionState(this.basicPropertiesActivationIssues);
    }

    get prioritySummaryState() {
        return this._summarySectionState(this.priorityActivationIssues);
    }

    get channelsSummaryState() {
        return this._summarySectionState(this.channelsActivationIssues);
    }

    get topicOfferingSummaryState() {
        return this._summarySectionState(this.topicOfferingActivationIssues);
    }

    get copyAssignmentSummaryState() {
        return this._summarySectionState(this.copyAssignmentActivationIssues);
    }

    get scoringSummaryState() {
        return this._summarySectionState(this.scoringActivationIssues);
    }

    get isStep1Valid() {
        return this.basicPropertiesActivationIssues.length === 0
            && this.priorityActivationIssues.length === 0;
    }

    get isStep2Valid() {
        return this.topicOfferingActivationIssues.length === 0;
    }

    get selectedChannelTypes() {
        return (this.activeCopyChannelTypes || []).filter(type => this._isCopyChannelTypeEnabled(type));
    }

    get isStep3Valid() {
        return this.copyAssignmentActivationIssues.length === 0;
    }

    get isStep4Valid() {
        if (!this.isScoringStepRequired) {
            return true;
        }
        return this.scoringActivationIssues.length === 0;
    }

    /** Full activation gate — all wizard steps must pass validation. */
    get isActivationReady() {
        return this.isStep1Valid && this.isStep2Valid && this.isStep3Valid && this.isStep4Valid;
    }

    get isActivationDisabled() {
        return !this.isActivationReady || isActivationBlockedByClone(this.isCloneMode);
    }

    get showSummaryActivationBlocker() {
        return this.isStep5 && !this.isActivationReady;
    }

    // Only render the offer panel when a matching offer was selected during offering
    // and its summary has loaded.
    get hasSelectedOfferSummary() {
        return this.offerSummaries && this.offerSummaries.length > 0;
    }

    // Shapes each loaded offer summary for the Summary-step panel: key rows always
    // visible, plus a collapsible attractiveness & properties section.
    get selectedOfferSummaries() {
        return (this.offerSummaries || []).map(o => {
            const expanded = !!this.expandedOfferParams[o.id];
            const params = o.parameters || [];
            return {
                id: o.id,
                name: o.name,
                status: o.status || '—',
                keyInfo: [
                    { label: 'Product Family', value: o.productFamily || '—' },
                    { label: 'Source Products', value: o.sourceProducts || '—' },
                    { label: 'Target Audience', value: o.targetAudience || '—' },
                    { label: 'Validity Period', value: this.formatValidity(o.validFrom, o.validTo) },
                    { label: 'Version', value: (o.versionNumber !== null && o.versionNumber !== undefined) ? String(o.versionNumber) : '—' },
                    { label: 'Currency', value: o.currencyCode || '—' }
                ],
                attractivenessScore: (o.attractivenessScore !== null && o.attractivenessScore !== undefined) ? String(o.attractivenessScore) : '—',
                parameters: params,
                paramsCount: params.length,
                isParamsExpanded: expanded,
                paramsChevron: expanded ? 'utility:chevrondown' : 'utility:chevronright',
                paramsSectionClass: `slds-section offer-params-section ${expanded ? 'slds-is-open' : ''}`
            };
        });
    }

    formatValidity(from, to) {
        if (from && to) return `${from} → ${to}`;
        return from || to || '—';
    }

    loadOfferSummaries() {
        if (!this.selectedOfferIds || this.selectedOfferIds.length === 0) {
            this.offerSummaries = [];
            return;
        }
        getOfferSummaries({ offerIds: this.selectedOfferIds })
            .then(data => { this.offerSummaries = data || []; })
            .catch(() => { this.offerSummaries = []; });
    }

    maybeLoadOfferSummaries() {
        if (this.currentStepKey === 'summary') {
            this.loadOfferSummaries();
        }
    }

    handleToggleOfferParams(event) {
        const offerId = event.currentTarget.dataset.id;
        if (!offerId) return;
        this.expandedOfferParams = {
            ...this.expandedOfferParams,
            [offerId]: !this.expandedOfferParams[offerId]
        };
    }

    handleToggleProductFamilySection() {
        this.isProductFamilySectionOpen = !this.isProductFamilySectionOpen;
    }

    handleToggleFonSection() {
        this.isFonSectionOpen = !this.isFonSectionOpen;
    }

    handleNextStep() {
        if (this.currentStep < this.maxWizardStep) {
            this.currentStep++;
            this._onStepChanged();
        }
    }

    handlePreviousStep() {
        if (this.currentStep > 1) {
            this.currentStep--;
            this._onStepChanged();
        }
    }

    handleWizardStepFocus(event) {
        const index = parseInt(event.detail.index, 10);
        if (Number.isNaN(index)) {
            return;
        }
        const step = this.wizardStepData[index];
        if (!step) {
            return;
        }
        if (step.value !== this.currentStep) {
            this.currentStep = step.value;
            this._onStepChanged();
        }
    }

    handleWizardStepBlur(event) {
        const stepIndex = event.detail.index;
        // Optional: react when a step loses focus (see progress-step docs).
        if (stepIndex === undefined || stepIndex === null) {
            return;
        }
    }

    _onStepChanged() {
        if (this.currentStep === 1) {
            this.loadTiers();
        }
        this.maybeLoadOfferSummaries();
        if (this.currentStepKey === 'copy') {
            this.fetchCopyVariantsForStep3();
        }
        // Refresh Model Definitions when entering Scoring so dictionary edits are visible.
        if (this.currentStepKey === 'scoring') {
            this.loadScoringModels();
            if (this.scoringConfigurationMethod === 'apriori') {
                this.loadAprioriContextFromState();
            }
        }
    }

    get topicDropdownContainerClass() {
        return `custom-dropdown-container topic-dropdown-container ${this.isTopicDropdownOpen ? 'slds-is-open' : ''}`;
    }

    get isOfferingProductFamily() { return this.selectedOfferingType === 'Product Family'; }
    get isOfferingFamilyOfNeeds() { return this.selectedOfferingType === 'Family of Needs'; }

    get customerTypeFilterOptions() {
        const types = new Set();
        Object.values(this.productFamilyCustomerTypes).forEach(arr => arr.forEach(ct => types.add(ct)));
        return [...types].sort().map(ct => ({
            label: ct,
            value: ct,
            isSelected: this.pfFilterCustomerTypes[0] === ct,
            className: `pf-filter-pill ${this.pfFilterCustomerTypes[0] === ct ? 'pf-filter-pill-active' : ''}`
        }));
    }

    get recordTypeFilterBadgeOptions() {
        return Object.keys(this.productFamilyByRecordType).sort().map(rt => ({
            label: rt,
            value: rt,
            isSelected: this.pfFilterRecordTypes[0] === rt,
            className: `pf-filter-pill ${this.pfFilterRecordTypes[0] === rt ? 'pf-filter-pill-active' : ''}`
        }));
    }

    get showProductFamilyGuide() {
        return this.pfFilterCustomerTypes.length !== 1 || this.pfFilterRecordTypes.length !== 1;
    }

    get fonFilterOptions() {
        const fons = new Set();
        Object.values(this.productFamilyToFoN).forEach(arr => arr.forEach(f => fons.add(f)));
        return [...fons].sort();
    }

    get filteredGroupedProductFamilyOptions() {
        if (this.showProductFamilyGuide) {
            return [];
        }
        const filtered = [];
        for (const group of this.groupedProductFamilyOptions) {
            if (this.pfFilterRecordTypes.length && !this.pfFilterRecordTypes.includes(group.recordType)) continue;
            const items = group.items.filter(pf => {
                if (this.pfFilterCustomerTypes.length) {
                    // Dependency maps are keyed by product Name, not dictionary Id.
                    const types = this.productFamilyCustomerTypes[pf.name] || [];
                    if (!this.pfFilterCustomerTypes.some(ct => types.includes(ct))) return false;
                }
                if (this.pfFilterFon) {
                    if (!(pf.fons || []).includes(this.pfFilterFon)) return false;
                }
                return true;
            });
            if (items.length > 0) filtered.push({ recordType: group.recordType, items });
        }
        return filtered;
    }

    get fonCustomerTypeFilterOptions() {
        const types = new Set();
        Object.values(this.fonCustomerTypes).forEach(arr => arr.forEach(ct => types.add(ct)));
        return [...types].sort().map(ct => ({
            label: ct,
            value: ct,
            className: `pf-filter-pill ${this.fonFilterCustomerTypes.includes(ct) ? 'pf-filter-pill-active' : ''}`
        }));
    }

    get filteredFamilyOfNeedsOptions() {
        if (!this.fonFilterCustomerTypes.length) return this.familyOfNeedsOptions;
        return this.familyOfNeedsOptions.filter(fon => {
            const types = this.fonCustomerTypes[fon.name] || [];
            return this.fonFilterCustomerTypes.some(ct => types.includes(ct));
        });
    }

    get showEmergencyToggle() {
        const ct = this.matchedCampaignType;
        return !!(ct && ct.Include_In_Emergency__c);
    }

    get hasActivationTypeOptions() {
        return (this._allCampaignTypes || []).length > 0;
    }

    get emergencyButtonClass() {
        return this.isEmergency 
            ? 'slds-button slds-button_icon slds-button_icon-border emergency-btn-active' 
            : 'slds-button slds-button_icon slds-button_icon-border emergency-btn-inactive';
    }

    get emergencyIconVariant() {
        return this.isEmergency ? 'warning' : '';
    }

    get priorityTierOptions() {
        const activationType = this.parentActivationType
            ? this.parentActivationType.toLowerCase().trim()
            : '';

        return this._allTiers.map(tier => {
            const supported = parseTierCampaignTypes(tier.Supported_Campaign_Types__c)
                .map(s => s.toLowerCase());
            const label = this.tierLabel(tier);
            const tierNumber = tier.Tier_Number__c;

            let isAllowed = false;
            if (this.isEmergency) {
                isAllowed = Number(tierNumber) === 1;
            } else if (Number(tierNumber) === 1) {
                // Tier 1 is reserved for emergency One-Off campaigns only.
                isAllowed = false;
            } else if (activationType) {
                // Empty Supported_Campaign_Types means the tier was not scoped — treat as available.
                isAllowed = supported.length === 0 || supported.some(s => s === activationType);
            } else {
                isAllowed = true;
            }

            const isSelected = this.selectedPriorityTier === label;
            const isDetailsExpanded = !!this.expandedTier[label];
            const attrRows = buildTierAttrRows(tier);
            const typeChips = buildTierTypeChips(tier);
            const exclusionChips = buildTierExclusionChips(tier);
            const hasDetails = attrRows.length > 0 || typeChips.length > 0 || exclusionChips.length > 0;
            const description = tier.Description__c || '';
            const showLearnMore = !!description || hasDetails;

            let pickerClass = 'slds-visual-picker slds-visual-picker_vertical tier-picker-compact';
            if (!isAllowed) {
                pickerClass += ' tier-picker-disabled';
            }
            if (isDetailsExpanded) {
                pickerClass += ' tier-picker-expanded';
            }

            return {
                label,
                value: label,
                inputId: `priority-tier-${tierNumber != null ? tierNumber : tier.Id}`,
                description,
                attrRows,
                typeChips,
                hasTypes: typeChips.length > 0,
                exclusionChips,
                hasExclusions: exclusionChips.length > 0,
                hasDetails,
                isDetailsExpanded,
                detailsChevron: isDetailsExpanded ? 'utility:chevrondown' : 'utility:chevronright',
                detailsToggleTitle: isDetailsExpanded ? 'Show less tier detail' : 'Show tier detail',
                showLearnMore,
                pickerClass,
                isDisabled: !isAllowed,
                isSelected
            };
        });
    }

    get selectedTierRecord() {
        if (!this.selectedPriorityTier) return null;
        return this._allTiers.find(t => this.tierLabel(t) === this.selectedPriorityTier) || null;
    }

    get showExclusionsSection() {
        return this.showManualExclusionDefinitions
            || this.showOtherMarketingActivationsOption
            || this.showCampaignGroupsExclusionOption;
    }

    get showManualExclusionDefinitions() {
        return isTierExclusionEnabled(this.selectedTierRecord, 'Excl_Manual_Suppressions__c');
    }

    get isManualExclusionsActive() {
        return this.showManualExclusionDefinitions && this.manualExclusionsEnabled;
    }

    get showOtherMarketingActivationsOption() {
        return isTierExclusionEnabled(this.selectedTierRecord, 'Excl_Other_Marketing_Activations__c')
            && this._hasCampaignField('Exclude_Other_Marketing_Activations__c');
    }

    get showCampaignGroupsExclusionOption() {
        return isTierExclusionEnabled(this.selectedTierRecord, 'Excl_Campaign_Groups__c')
            && this._hasCampaignField('Exclude_Campaign_Groups__c')
            && this._hasCampaignField('Exclude_Campaign_Group_Dict_Ids__c');
    }

    get campaignGroupExclusionOptions() {
        const options = [];
        (this._allCampaignTypes || []).forEach(typeRecord => {
            const typeName = typeRecord.Name || '';
            const groups = typeRecord.Campaign_Groups_by_Type__r;
            const groupRows = Array.isArray(groups) ? groups : (groups?.records || []);
            groupRows.forEach(group => {
                if (!group?.Id) return;
                const groupName = group.Name || group.Id;
                options.push({
                    label: typeName ? `${groupName} (${typeName})` : groupName,
                    value: group.Id
                });
            });
        });
        return options.sort((left, right) => left.label.localeCompare(right.label));
    }

    _campaignGroupDictionaryLabel(dictId) {
        const match = (this.campaignGroupExclusionOptions || []).find(opt => opt.value === dictId);
        return match ? match.label : dictId;
    }

    get activationOptions() {
        return (this._allCampaignTypes || []).map(ct => {
            const label = ct.Name || '';
            const typeKey = this._activationTypeKey(label) || 'type';
            const selected = this.selectedActivationTypeId === ct.Id;
            const icon = (ct.Campaign_Type_Icon__c || 'utility:campaign').trim();
            return {
                label,
                value: ct.Id,
                icon,
                isSelected: selected,
                pickerClass: `activation-type-picker${selected ? ' activation-type-picker--selected' : ''}`,
                iconClass: `activation-btn-icon activation-btn-icon--${typeKey}`
            };
        });
    }

    get scoringModelOptions() {
        return (this._scoringModels || []).map(m => {
            const version = m.Version__c != null ? ` v${m.Version__c}` : '';
            const modelId = m.Model_Id__c ? ` (${m.Model_Id__c})` : '';
            const source = m.Scoring_Model_Source_System__c
                ? ` · ${m.Scoring_Model_Source_System__c}`
                : '';
            const inactive = m.Is_Active__c ? '' : ' · Inactive';
            return {
                label: `${m.Name}${version}${modelId}${source}${inactive}`,
                value: m.Id
            };
        });
    }

    get hasScoringModels() {
        return this.scoringModelOptions.length > 0;
    }

    get scoringModelEmptyMessage() {
        return this.scoringModelLoadError
            || 'No model definitions yet. Add them in Marketing Dictionary → Scoring → Model Definitions.';
    }

    get activateButtonLabel() {
        return 'Activate Campaign';
    }

    /** Campaign Name for persistence; draft save may auto-generate when empty. */
    _resolveCampaignBaseNameForSave() {
        const trimmed = (this.campaignName || '').trim();
        if (trimmed) {
            return trimmed;
        }
        return `Draft${Date.now()}`;
    }

    get offeringTypeOptions() {
        return this.offeringTypesData.map(o => {
            const enabled = o.value === 'Family of Needs'
                ? this.familiesOfNeedsOfferingEnabled === true
                : this.productFamiliesOfferingEnabled !== false;
            return {
                ...o,
                uniqueId: `offering-radio-${o.value}`,
                isChecked: this.selectedOfferingType === o.value,
                isDisabled: !enabled,
                buttonClass: `slds-button slds-radio_button${enabled ? '' : ' offering-type-disabled'}`
            };
        });
    }
    toCamelCase(str) {
        if (!str) return '';
        return str.trim().split(/\s+/).map(word =>
            word.charAt(0).toUpperCase() + word.slice(1)
        ).join('');
    }

    /** CMP_{Locale}_{ActivationType}_{CampaignGroup}_{CampaignName}; empty segments are skipped. */
    _composeCampaignName(baseName) {
        const groupLabel = this.showCampaignGroup ? this._selectedCampaignGroupLabel() : '';
        return [
            'CMP',
            this.selectedLocaleName,
            activationTypeToken(this.parentActivationType),
            campaignNameToken(groupLabel),
            baseName
        ].filter(Boolean).join('_');
    }

    /** Reverse of _composeCampaignName for saved records; also accepts the older CMP_AO_Name format. */
    _extractCampaignBaseName(fullName, localeName, typeName, groupName) {
        const localePrefix = legacyCampaignLocaleTokens(localeName)
            .map(token => `CMP_${token}_`)
            .find(prefix => fullName.startsWith(prefix));
        if (localePrefix) {
            const tokens = fullName.substring(localePrefix.length).split('_');
            const typeToken = activationTypeToken(typeName);
            if (typeToken && tokens.length > 1 && tokens[0] === typeToken) tokens.shift();
            const groupToken = campaignNameToken(groupName);
            if (groupToken && tokens.length > 1 && tokens[0] === groupToken) tokens.shift();
            return tokens.join('_');
        }
        const legacyPrefixes = ['CMP_AO_', 'CMP_TR_', 'CMP_OO_', 'CMP_EM_', 'CMP_'];
        for (const pfx of legacyPrefixes) {
            if (fullName.startsWith(pfx)) {
                return fullName.substring(pfx.length);
            }
        }
        return fullName;
    }

    get modalTitle() {
        const camelName = this.toCamelCase(this.campaignName);
        if (camelName) return this._composeCampaignName(camelName);
        return this.isEditMode ? 'Edit Campaign' : this._composeCampaignName('{YourCampaignName}');
    }


    get filteredMatchingOffers() {
        const q = (this.offerSearchTerm || '').toLowerCase();
        const list = q
            ? this.matchingOffers.filter(o => o.name.toLowerCase().includes(q))
            : this.matchingOffers;
        return list.map(o => {
            const selected = this.selectedOfferIds.includes(o.id);
            const expanded = this.expandedOfferPreviewId === o.id;
            const preview = this.offerPreviewById[o.id];
            const loading = this.offerPreviewLoadingId === o.id;
            const error = this.offerPreviewErrorById[o.id] || '';
            return {
                ...o,
                selected,
                matchReason: this.buildOfferMatchReason(o),
                rowClass: `slds-hint-parent${selected ? ' offer-row-selected' : ''}${expanded ? ' offer-row-expanded' : ''}`,
                toggleIcon: selected ? 'utility:check' : 'utility:add',
                toggleTitle: selected ? 'Remove offer' : 'Add offer',
                toggleAssistive: selected ? 'Remove offer' : 'Add offer',
                isExpanded: expanded,
                previewRowKey: `${o.id}-preview`,
                previewRowClass: expanded ? 'offer-preview-row' : 'offer-preview-row slds-hide',
                previewAriaHidden: expanded ? 'false' : 'true',
                expandIcon: expanded ? 'utility:chevronup' : 'utility:chevrondown',
                expandTitle: expanded ? 'Hide offer details' : 'Review offer details',
                expandAssistive: expanded ? `Collapse ${o.name}` : `Expand ${o.name}`,
                expandAriaExpanded: expanded ? 'true' : 'false',
                isPreviewLoading: loading,
                previewError: error,
                hasPreview: !!preview && !loading && !error,
                previewStatus: preview?.status || '—',
                previewVersion: (preview?.versionNumber !== null && preview?.versionNumber !== undefined)
                    ? String(preview.versionNumber)
                    : '—',
                previewIsPromo: preview?.isPromo === true,
                previewAttractiveness: (preview?.attractivenessScore !== null && preview?.attractivenessScore !== undefined)
                    ? String(preview.attractivenessScore)
                    : null,
                previewKeyInfo: preview
                    ? [
                        { label: 'Product Family', value: preview.productFamily || '—' },
                        { label: 'Source Products', value: preview.sourceProducts || '—' },
                        { label: 'Target Audience', value: preview.targetAudience || '—' },
                        { label: 'Validity', value: this.formatValidity(preview.validFrom, preview.validTo) },
                        { label: 'Country', value: preview.countryCode || '—' },
                        { label: 'Currency', value: preview.currencyCode || '—' }
                    ]
                    : [],
                previewParameters: (preview?.parameters || []).slice(0, 8),
                hasPreviewParameters: (preview?.parameters || []).length > 0,
                previewMoreParamCount: Math.max(0, (preview?.parameters || []).length - 8),
                hasMorePreviewParams: (preview?.parameters || []).length > 8
            };
        });
    }

    buildOfferMatchReason(offer) {
        const offerFamilies = (offer.productFamilies || '')
            .split(';').map(s => s.trim()).filter(Boolean);
        const offerProducts = (offer.sourceProducts || '')
            .split(';').map(s => s.trim()).filter(Boolean);

        const checkedFoN = this.isOfferingFamilyOfNeeds;
        // Options use dictionary Ids as value; offer matching / reasons use Names.
        const selectedNames = checkedFoN
            ? this.familyOfNeedsOptions.filter(o => o.checked).map(o => o.name)
            : this.productFamilyOptions.filter(o => o.checked).map(o => o.name);

        // When in FoN mode a selected FoN pulls in offers through its member product
        // families, so translate the checked FoNs into the families used for matching.
        let selectionFamilies = selectedNames;
        if (checkedFoN) {
            const fam = new Set();
            selectedNames.forEach(fon => {
                (this.fonToProductFamilies[fon] || []).forEach(pf => fam.add(pf));
            });
            selectionFamilies = [...fam];
        }

        const matched = offerFamilies.filter(f => selectionFamilies.includes(f));
        const parts = [];

        if (checkedFoN && selectedNames.length) {
            const pullingFoN = selectedNames.filter(fon =>
                (this.fonToProductFamilies[fon] || []).some(pf => offerFamilies.includes(pf))
            );
            if (pullingFoN.length) {
                parts.push(`Matches your selection — Family of Needs: ${pullingFoN.join(', ')}`);
            }
        }

        if (matched.length) {
            parts.push(`Matches your selection — Product Families: ${matched.join(', ')}`);
        } else if (offerFamilies.length) {
            parts.push(`Matched on Product Family: ${offerFamilies.join(', ')}`);
        }

        if (offerProducts.length) {
            parts.push(`Products: ${offerProducts.join(', ')}`);
        }

        const others = offerFamilies.filter(f => !matched.includes(f));
        if (matched.length && others.length) {
            parts.push(`Also covers: ${others.join(', ')}`);
        }

        return parts.length ? parts.join('\n') : `Active offer matching your current selection.`;
    }

    get selectedOffersCount() {
        return this.selectedOfferIds.length;
    }

    handleOfferSearch(event) {
        this.offerSearchTerm = event.target.value;
    }

    handleOfferToggle(event) {
        const offerId = event.currentTarget.dataset.id;
        if (this.selectedOfferIds.includes(offerId)) {
            this.selectedOfferIds = this.selectedOfferIds.filter(id => id !== offerId);
        } else {
            this.selectedOfferIds = [...this.selectedOfferIds, offerId];
        }
    }

    handleOfferPreviewToggle(event) {
        event.stopPropagation();
        const offerId = event.currentTarget.dataset.id;
        if (!offerId) return;
        if (this.expandedOfferPreviewId === offerId) {
            this.expandedOfferPreviewId = null;
            return;
        }
        this.expandedOfferPreviewId = offerId;
        this._ensureOfferPreview(offerId);
    }

    _ensureOfferPreview(offerId) {
        if (Object.prototype.hasOwnProperty.call(this.offerPreviewById, offerId)
            || this.offerPreviewLoadingId === offerId) {
            return;
        }
        this.offerPreviewLoadingId = offerId;
        this.offerPreviewErrorById = { ...this.offerPreviewErrorById, [offerId]: '' };
        getOfferSummaries({ offerIds: [offerId] })
            .then(data => {
                const row = (data || [])[0] || null;
                this.offerPreviewById = { ...this.offerPreviewById, [offerId]: row };
                if (!row) {
                    this.offerPreviewErrorById = {
                        ...this.offerPreviewErrorById,
                        [offerId]: 'Active version details are unavailable for this offer.'
                    };
                }
            })
            .catch(() => {
                this.offerPreviewById = { ...this.offerPreviewById, [offerId]: null };
                this.offerPreviewErrorById = {
                    ...this.offerPreviewErrorById,
                    [offerId]: 'Could not load offer details. Try again or open the offer record.'
                };
            })
            .finally(() => {
                if (this.offerPreviewLoadingId === offerId) {
                    this.offerPreviewLoadingId = null;
                }
            });
    }

    // Open Offer record page in a new tab only so the Campaign Wizard stays put.
    handleModifyOffer(event) {
        event.stopPropagation();
        const offerId = event.currentTarget.dataset.id;
        if (!offerId) return;
        const pageRef = {
            type: 'standard__recordPage',
            attributes: {
                recordId: offerId,
                objectApiName: 'Offer__c',
                actionName: 'view'
            }
        };
        this[NavigationMixin.GenerateUrl](pageRef)
            .then(url => {
                if (!url) {
                    this.dispatchEvent(new ShowToastEvent({
                        title: 'Open offer',
                        message: 'Could not open the offer in a new tab. Allow pop-ups for this site, or open Offers from the app launcher.',
                        variant: 'warning',
                        mode: 'sticky'
                    }));
                    return;
                }
                const opened = window.open(url, '_blank', 'noopener,noreferrer');
                if (!opened) {
                    this.dispatchEvent(new ShowToastEvent({
                        title: 'Open offer',
                        message: 'Pop-up blocked. Allow pop-ups for Salesforce to open the offer without leaving this campaign.',
                        variant: 'warning',
                        mode: 'sticky'
                    }));
                }
            })
            .catch(() => {
                this.dispatchEvent(new ShowToastEvent({
                    title: 'Open offer',
                    message: 'Could not open the offer in a new tab. The Campaign Wizard was left open so your work is safe.',
                    variant: 'error',
                    mode: 'sticky'
                }));
            });
    }

    fetchMatchingOffers() {
        // Persist offerings as dictionary Ids, but Offer_Version__c still matches on Names.
        const pfNames = this.productFamilyOptions.filter(o => o.checked).map(o => o.name);
        const checkedFonNames = this.familyOfNeedsOptions.filter(o => o.checked).map(o => o.name);
        const offeringRestorePending = !!(this.editProductFamilyValues || this.editFamilyOfNeedsValues);

        if (pfNames.length === 0 && checkedFonNames.length === 0) {
            this.matchingOffers = [];
            // Do not wipe edit-mode offer IDs while PF/FoN checkboxes are still restoring.
            if (!offeringRestorePending && !this.editSavedOfferIds) {
                this.selectedOfferIds = [];
                this.offerSearchTerm = '';
            }
            return;
        }
        // Offers store a single product family, never a Family of Needs name, so a checked
        // FoN must be expanded into its member product families before matching. An offer
        // shows if ANY of those families matches an active offer version.
        const fonFamilies = new Set();
        checkedFonNames.forEach(fon => {
            (this.fonToProductFamilies[fon] || []).forEach(pf => fonFamilies.add(pf));
        });
        const fons = [...fonFamilies];
        this.isLoadingOffers = true;
        getMatchingOffers({ productFamilies: pfNames, familyOfNeeds: fons })
            .then(data => {
                this.matchingOffers = data || [];
                const matchedIds = new Set(this.matchingOffers.map(o => o.id));

                // Prefer still-pending edit selections, then keep any current selections that match.
                const pendingIds = this.editSavedOfferIds || [];
                const restored = pendingIds.filter(id => matchedIds.has(id));
                const kept = this.selectedOfferIds.filter(id => matchedIds.has(id));
                this.selectedOfferIds = [...new Set([...restored, ...kept])];
                if (this.editSavedOfferIds) {
                    this.editSavedOfferIds = null;
                }
                this.isLoadingOffers = false;
            })
            .catch(() => { this.isLoadingOffers = false; });
    }

    scheduleFetchOffers() {
        clearTimeout(this._offerFetchTimer);
        // eslint-disable-next-line @lwc/lwc/no-async-operation
        this._offerFetchTimer = setTimeout(() => this.fetchMatchingOffers(), 300);
    }

    // --- STEP 3: COPY ASSIGNMENT LOGIC ---

    _iconForChannelType(channelType) {
        return this.channelIconByType[channelType] || 'utility:connected_apps';
    }

    get copyChannelTabs() {
        return (this.activeCopyChannelTypes || []).map(type => {
            const enabled = this._isCopyChannelTypeEnabled(type);
            const isActive = enabled && this.activeCopyChannelValue === type;
            const selectedCount = this.copyVariantData.filter(
                v => v.channel === type && this.selectedCopyVariantIds.includes(v.id)
            ).length;
            return {
                label: type,
                value: type,
                enabled,
                isActiveTab: isActive,
                selectedCount: selectedCount > 0 ? selectedCount : null,
                rowClass: `copy-channel-sidebar-row${isActive ? ' slds-is-active' : ''}${enabled ? '' : ' copy-channel-sidebar-row_disabled'}`,
                linkClass: `slds-vertical-tabs__link copy-channel-tab-link${enabled ? '' : ' copy-channel-tab-link_disabled'}`,
                tabAriaDisabled: enabled ? 'false' : 'true',
                tabTabIndex: enabled ? '0' : '-1',
                icon: this._iconForChannelType(type)
            };
        });
    }

    get isActiveCopyChannelEnabled() {
        return this._isCopyChannelTypeEnabled(this.activeCopyChannelValue);
    }

    get copyChannelDisabledHint() {
        return `Enable ${this.activeCopyChannelLabel} using the toggle to load published message variants.`;
    }

    get activeCopyChannelLabel() {
        return this.activeCopyChannelValue || '';
    }

    get activeChannelSelectedCopyCount() {
        return this.copyVariantData.filter(
            v => v.channel === this.activeCopyChannelValue && this.selectedCopyVariantIds.includes(v.id)
        ).length;
    }

    get activeChannelCopyVariants() {
        const channel = this.activeCopyChannelValue;
        if (!channel || !this._isCopyChannelTypeEnabled(channel)) {
            return [];
        }
        const channelVariants = this.copyVariantData.filter(v => v.channel === channel);
        const selectedInChannel = channelVariants.filter(v => this.selectedCopyVariantIds.includes(v.id));
        const selectedWeightSum = selectedInChannel.reduce(
            (sum, v) => sum + (v.weightNumeric ?? 0),
            0
        );
        const selectedCount = selectedInChannel.length;

        return channelVariants.map(v => {
            const selected = this.selectedCopyVariantIds.includes(v.id);
            const normalizedWeight = selected
                ? formatNormalizedWeightPercent(v.weightNumeric ?? 0, selectedWeightSum, selectedCount)
                : '—';
            return {
                ...v,
                selected,
                normalizedWeight,
                rowClass: selected ? 'slds-hint-parent offer-row-selected' : 'slds-hint-parent',
                toggleIcon: selected ? 'utility:check' : 'utility:add',
                toggleTitle: selected ? 'Remove variant' : 'Add variant',
                toggleAssistive: selected ? `Remove ${v.messageName}` : `Add ${v.messageName}`,
                statusClass: copyStatusBadgeClass(v.status)
            };
        });
    }

    handleCopyVariantPreview(event) {
        const variantId = event.currentTarget.dataset.id;
        if (!variantId) {
            return;
        }
        // Standalone Copy Editor tab (Copy_Center_Editor flexipage). Do not use
        // Copy_Cockpit_Editor — that tab hosts the cockpit list. Never Navigate in
        // this tab: the Campaign Wizard must stay put.
        const pageRef = {
            type: 'standard__navItemPage',
            attributes: { apiName: 'Copy_Center_Editor' },
            state: { c__recordId: variantId }
        };
        this[NavigationMixin.GenerateUrl](pageRef)
            .then(url => {
                if (!url) {
                    this.dispatchEvent(new ShowToastEvent({
                        title: 'Copy Editor',
                        message: 'Could not open Copy Editor in a new tab. Allow pop-ups for this site, or open Copy Center from the app launcher.',
                        variant: 'warning',
                        mode: 'sticky'
                    }));
                    return;
                }
                const opened = window.open(url, '_blank', 'noopener,noreferrer');
                if (!opened) {
                    this.dispatchEvent(new ShowToastEvent({
                        title: 'Copy Editor',
                        message: 'Pop-up blocked. Allow pop-ups for Salesforce to open the Copy Editor without leaving this campaign.',
                        variant: 'warning',
                        mode: 'sticky'
                    }));
                }
            })
            .catch(() => {
                this.dispatchEvent(new ShowToastEvent({
                    title: 'Copy Editor',
                    message: 'Could not open Copy Editor in a new tab. The Campaign Wizard was left open so your work is safe.',
                    variant: 'error',
                    mode: 'sticky'
                }));
            });
    }

    handleCopyChannelSelect(event) {
        event.preventDefault();
        const value = event.currentTarget.dataset.value;
        if (!value || !this._isCopyChannelTypeEnabled(value)) {
            return;
        }
        this.activeCopyChannelValue = value;
    }

    handleCopyChannelEnableToggle(event) {
        event.stopPropagation();
        const type = event.currentTarget.dataset.value;
        if (!type) return;
        const enabled = event.target.checked;
        this.copyChannelEnabledByType = { ...this.copyChannelEnabledByType, [type]: enabled };
        this._syncChannelChecksFromCopyEnables();
        if (!enabled) {
            this.selectedCopyVariantIds = this.selectedCopyVariantIds.filter(id => {
                const variant = this.copyVariantData.find(v => v.id === id);
                return !variant || variant.channel !== type;
            });
            this._ensureActiveCopyChannel();
        }
        if (enabled) {
            this.activeCopyChannelValue = type;
        }
        this.fetchCopyVariantsForStep3();
    }

    handleCopyVariantToggle(event) {
        const variantId = event.currentTarget.dataset.id;
        if (this.selectedCopyVariantIds.includes(variantId)) {
            this.selectedCopyVariantIds = this.selectedCopyVariantIds.filter(id => id !== variantId);
        } else {
            this.selectedCopyVariantIds = [...this.selectedCopyVariantIds, variantId];
        }
    }

    // Hook this into `_onStepChanged()` in your JS so it queries when Step 3 opens:
    _ensureActiveCopyChannel() {
        const catalog = this.activeCopyChannelTypes || [];
        if (!catalog.length) {
            this.activeCopyChannelValue = '';
            return;
        }
        if (!catalog.includes(this.activeCopyChannelValue)
            || !this._isCopyChannelTypeEnabled(this.activeCopyChannelValue)) {
            const firstEnabled = catalog.find(t => this._isCopyChannelTypeEnabled(t));
            this.activeCopyChannelValue = firstEnabled || '';
        }
    }

    fetchCopyVariantsForStep3() {
        this._ensureActiveCopyChannel();
        const channelTypes = this.selectedChannelTypes;
        const productFamilyNames = this.productFamilyOptions.filter(o => o.checked).map(o => o.name);
        const offerIds = this.selectedOfferIds || [];

        if (channelTypes.length === 0 || (productFamilyNames.length === 0 && offerIds.length === 0)) {
            this.copyVariantData = [];
            this.isLoadingCopy = false;
            return;
        }

        this.isLoadingCopy = true;
        getPublishedVariantsForWizard({ channelTypes, productFamilyNames, offerIds })
            .then(rows => {
                this.copyVariantData = (rows || []).map(row => {
                    const messageName = wizardMessageNameFromRow(row);
                    const variantNumber = wizardMessageVariantFromRow(row);
                    const messageType = wizardMessageTypeFromRow(row);
                    return {
                        id: row.Id,
                        channel: row.Channel_Type__c,
                        name: row.Name,
                        messageName,
                        messageType,
                        variantNumber,
                        weight: formatVariantWeight(
                            row.Display_Probability_Manual__c,
                            row.Display_Probability__c
                        ),
                        weightNumeric: variantWeightNumeric(
                            row.Display_Probability_Manual__c,
                            row.Display_Probability__c
                        ),
                        language: row.Language__c || '—',
                        status: row.Status__c
                    };
                });
                const validIds = new Set(this.copyVariantData.map(v => v.id));
                const pending = this.editSavedCopyVariantIds || [];
                const restored = pending.filter(id => validIds.has(id));
                const kept = this.selectedCopyVariantIds.filter(id => validIds.has(id));
                this.selectedCopyVariantIds = [...new Set([...restored, ...kept])];
                if (this.editSavedCopyVariantIds) {
                    this.editSavedCopyVariantIds = null;
                }
            })
            .catch(() => {
                this.copyVariantData = [];
                this.dispatchEvent(
                    new ShowToastEvent({
                        title: 'Channels & Copy',
                        message: 'Could not load published message variants.',
                        variant: 'error'
                    })
                );
            })
            .finally(() => {
                this.isLoadingCopy = false;
            });
    }

    get summaryCopyAssignment() {
        const channelTypes = this.selectedChannelTypes;
        if (!this.selectedCopyVariantIds.length) {
            return 'None selected';
        }
        const parts = channelTypes.map(type => {
            const count = this.copyVariantData.filter(
                v => v.channel === type && this.selectedCopyVariantIds.includes(v.id)
            ).length;
            return `${type}: ${count}`;
        });
        return parts.join('; ');
    }

    get summaryActiveFrom() {
        return this.formatSummaryDateTime(this.activeFrom);
    }

    get summaryActiveTo() {
        return this.formatSummaryDateTime(this.activeTo);
    }

    get summaryCampaignDuration() {
        if (!this.showCampaignDurationField) {
            return '—';
        }
        return this.campaignDurationDays || '—';
    }

    get summaryEventValidityWindow() {
        if (!this.showEventValidityWindowField) {
            return '—';
        }
        return this.eventValidityWindowDays || '—';
    }

    formatSummaryDateTime(value) {
        if (!value) {
            return '—';
        }
        const d = new Date(value);
        if (Number.isNaN(d.getTime())) {
            return value;
        }
        return d.toLocaleString('en-GB', {
            day: 'numeric',
            month: 'short',
            year: 'numeric',
            hour: '2-digit',
            minute: '2-digit'
        });
    }

    handleSave() {
        this.isLoading = true;
        this.executeSubCampaignSave({ activate: false, closeOnSuccess: false });
    }

    handleSaveAndClose() {
        this.isLoading = true;
        this.executeSubCampaignSave({ activate: false, closeOnSuccess: true });
    }

    handleActivate() {
        if (!this.isActivationReady || isActivationBlockedByClone(this.isCloneMode)) return;
        if (this.isAprioriScoreConfiguration && this.aprioriContextReady && this.isValidScoreValue(this.aprioriScore)) {
            this._checkAprioriBeforeActivation();
            return;
        }
        this._activateCampaign();
    }

    _activateCampaign() {
        this.isLoading = true;
        this.executeSubCampaignSave({ activate: true, closeOnSuccess: true });
    }

    /**
     * Activating publishes the apriori score. Ask the server for the score that is live right now (it may have changed
     * since the wizard opened, or since this draft was saved) and require a confirmation when it differs.
     */
    _checkAprioriBeforeActivation() {
        this.isLoading = true;
        checkAprioriBeforePublish({
            topicId: this.selectedTopicId,
            productFamilyIds: this.aprioriProductFamilyIds,
            score: this.aprioriScore
        })
            .then(check => {
                const confirmedAgainstLive = this.aprioriChangeConfirmed && check?.liveScore === this.aprioriBaselineScore;
                if (check?.differs && !confirmedAgainstLive) {
                    this.isLoading = false;
                    this.aprioriOverwriteCheck = check;
                    this.showAprioriOverwriteModal = true;
                    return;
                }
                this._activateCampaign();
            })
            .catch(err => {
                this.isLoading = false;
                this.showErrorToast(err);
            });
    }

    handleAprioriOverwriteConfirm() {
        this.showAprioriOverwriteModal = false;
        this.aprioriOverwriteCheck = null;
        this._activateCampaign();
    }

    handleAprioriOverwriteCancel() {
        this.showAprioriOverwriteModal = false;
        this.aprioriOverwriteCheck = null;
    }

    get aprioriOverwriteText() {
        const check = this.aprioriOverwriteCheck;
        if (!check) return '';
        return aprioriOverwriteMessage({
            hasMixedScores: check.hasMixedScores,
            liveScore: check.liveScore,
            newScore: this.aprioriScore,
            sourceCampaignName: check.sourceCampaignName,
            liveSince: check.liveSince
        });
    }

    executeSubCampaignSave({ activate = false, closeOnSuccess = true } = {}) {
        if (isActivationBlockedByClone(this.isCloneMode)) {
            // The first save of a clone is always a draft.
            activate = false;
        }
        const exclusionError = this._validateExclusionMappingsForSave();
        if (exclusionError) {
            this.isLoading = false;
            this.dispatchEvent(new ShowToastEvent({
                title: 'Exclusion mapping required',
                message: exclusionError,
                variant: 'warning'
            }));
            return;
        }
        const fields = {};
        const num = (v) => v === '' || v === null || v === undefined ? null : Number(v);

        const baseName = this._resolveCampaignBaseNameForSave();
        fields['Name'] = this._composeCampaignName(this.toCamelCase(baseName));
        fields['Locale_Dict__c'] = this.selectedLocaleId || null;
        fields['Locale_Code__c'] = isSalesforceLocaleCode(this.selectedLocaleName) ? this.selectedLocaleName : null;
        fields['Type'] = 'Standard';
        // Org picklist uses Planned for draft campaigns (no separate Draft value).
        fields['Status'] = activate ? 'Active' : 'Planned';
        fields['IsActive'] = activate === true;
        fields['Campaign_Group_Dict__c'] = this.showCampaignGroup ? (this.selectedCampaignGroupId || null) : null;
        // Topic Id is SSOT; Topic_Name__c is a denormalized label for list views / legacy.
        this._resolveTopicSelection();
        fields['Topic_Dict__c'] = this.selectedTopicId || null;
        fields['Topic_Name__c'] = this.topicName || null;
        fields['Priority_Tier__c'] = this.selectedPriorityTier || null;
        fields['Activation_Type_Dict__c'] = this.selectedActivationTypeId || null;
        fields['Activation_Type__c'] = this.parentActivationType || null;
        fields['Active_From__c'] = this.activeFrom || null;
        fields['Active_To__c'] = this.activeTo || null;
        if (this._hasCampaignField('Validity_Days__c')) {
            fields['Validity_Days__c'] = this.showEventValidityWindowField
                ? num(this.eventValidityWindowDays)
                : null;
        }
        fields['Duration_Days__c'] = this.showCampaignDurationField
            ? num(this.campaignDurationDays)
            : null;
        this._applyExclusionsToSaveFields(fields);
        fields['Offering_Type__c'] = this.selectedOfferingType || null;
        if (this.isScoringStepRequired) {
            if (this.scoringConfigurationMethod === 'apriori') {
                fields['Scoring_Method__c'] = 'A-priori';
                fields['Overall_Score__c'] = num(this.aprioriScore);
                fields['Fallback_Score__c'] = null;
                fields['Scoring_Model_Dict__c'] = null;
            } else {
                fields['Scoring_Method__c'] = 'Pick a Model';
                fields['Overall_Score__c'] = null;
                fields['Fallback_Score__c'] = null;
                fields['Scoring_Model_Dict__c'] = this.selectedScoringModelId || null;
            }
        } else {
            fields['Scoring_Method__c'] = null;
            fields['Overall_Score__c'] = null;
            fields['Fallback_Score__c'] = null;
            fields['Scoring_Model_Dict__c'] = null;
        }

        fields['Assigned_Channels__c'] = this.channels
            .filter(c => c.checked && !c.disabled)
            .map(c => c.label)
            .join('; ');

        if (this.isOfferingProductFamily) {
            const selected = this.productFamilyOptions.filter(o => o.checked);
            // Ids in background; Names on the record page / list views.
            fields['Product_Family_Ids__c'] = selected.map(o => o.value).join('; ') || null;
            fields['Product_Family__c'] = selected.map(o => o.name).join('; ') || null;
            fields['Family_of_Needs_Ids__c'] = null;
            fields['Family_of_Needs__c'] = null;
        } else if (this.isOfferingFamilyOfNeeds) {
            const selected = this.familyOfNeedsOptions.filter(o => o.checked);
            fields['Family_of_Needs_Ids__c'] = selected.map(o => o.value).join('; ') || null;
            fields['Family_of_Needs__c'] = selected.map(o => o.name).join('; ') || null;
            fields['Product_Family_Ids__c'] = null;
            fields['Product_Family__c'] = null;
        }

        const successMessage = activate
            ? 'Campaign activated successfully.'
            : (closeOnSuccess ? 'Campaign saved as draft.' : 'Progress saved. You can continue in the wizard.');

        const finishSuccess = (campId) => {
            this.isLoading = false;
            this.dispatchEvent(new ShowToastEvent({ title: 'Success!', message: successMessage, variant: 'success' }));
            if (closeOnSuccess || activate) {
                this.navigateToRecord(campId);
            } else {
                this.isCloneMode = false;
                this.recordId = campId;
                this.isEditMode = true;
            }
        };

        if (this.isEditMode) {
            fields['Id'] = this.recordId;
            const recordInput = { fields };
            updateRecord(recordInput)
                .then(() => this.persistCampaignOffers(this.recordId))
                .then(() => this.persistCampaignCopyVariants(this.recordId))
                .then(() => finishSuccess(this.recordId))
                .catch(err => {
                    this.isLoading = false;
                    this.showErrorToast(err);
                });
        } else {
            createRecord({ apiName: 'Campaign', fields })
                .then(camp => this.persistCampaignOffers(camp.id)
                    .then(() => this.persistCampaignCopyVariants(camp.id))
                    .then(() => camp.id))
                .then(campId => finishSuccess(campId))
                .catch(err => {
                    this.isLoading = false;
                    this.showErrorToast(err);
                });
        }
    }

    persistCampaignOffers(campaignId) {
        const offerIds = this.isOfferingProductFamily || this.isOfferingFamilyOfNeeds
            ? this.selectedOfferIds
            : [];
        return saveCampaignOffers({ campaignId, offerIds });
    }

    persistCampaignCopyVariants(campaignId) {
        return saveCampaignCopyVariants({
            campaignId,
            messageVariantIds: this.selectedCopyVariantIds || []
        });
    }

    navigateToRecord(recordId) {
        this[NavigationMixin.Navigate]({
            type: 'standard__recordPage',
            attributes: { recordId: recordId, objectApiName: 'Campaign', actionName: 'view' }
        });
        this.dispatchEvent(new CustomEvent('close'));
    }

    showErrorToast(error) {
        let msg = 'Database transaction runtime failure.';
        if (error?.body?.message) {
            msg = error.body.message;
        } else if (error?.body?.output?.errors && error.body.output.errors.length > 0) {
            msg = error.body.output.errors.map(e => e.message).join('; ');
        } else if (error?.body?.fieldErrors) {
            const fieldMsgs = [];
            for (const [field, errs] of Object.entries(error.body.fieldErrors)) {
                errs.forEach(e => fieldMsgs.push(`${field}: ${e.message}`));
            }
            msg = fieldMsgs.join('; ') || msg;
        } else if (error?.message) {
            msg = error.message;
        }
        console.error('Campaign save error:', JSON.stringify(error));
        this.dispatchEvent(new ShowToastEvent({ title: 'System Error', message: msg, variant: 'error', mode: 'sticky' }));
    }

    handleContainerClick(event) {
        // Document outside-click does not run here because we stop propagation on the modal shell.
        if (!event.target.closest('.exclusion-multi-picker')) {
            this._closeAllExclusionPickers();
        }
        if (!event.target.closest('.slds-combobox_container')) {
            this.isTopicDropdownOpen = false;
        }
        event.stopPropagation();
    }

    handleBackdropClick() {
        this.handleCancel();
    }

    handleCancel() {
        if (this.isEditMode) {
            this.navigateToRecord(this.recordId);
        } else {
            this.dispatchEvent(new CustomEvent('close'));
        }
    }

    handleSwitchToClassic() {
        if (this.isEditMode) {
            this[NavigationMixin.Navigate]({
                type: 'standard__recordPage',
                attributes: { recordId: this.recordId, objectApiName: 'Campaign', actionName: 'edit' }
            });
        } else {
            this[NavigationMixin.Navigate]({ type: 'standard__objectPage', attributes: { objectApiName: 'Campaign', actionName: 'new' }, state: { nooverride: '1' } });
        }
    }
}