import { LightningElement, track, wire } from 'lwc';
import { ShowToastEvent } from 'lightning/platformShowToastEvent';
import { refreshApex } from '@salesforce/apex';
import getPersonRecords from '@salesforce/apex/MarketingDictionaryManagerController.getPersonRecords';
import getCampaignRecords from '@salesforce/apex/MarketingDictionaryManagerController.getCampaignRecords';
import saveCampaignRecord from '@salesforce/apex/MarketingDictionaryManagerController.saveCampaignRecord';
import saveCampaignRecordsBulk from '@salesforce/apex/MarketingDictionaryManagerController.saveCampaignRecordsBulk';
import saveActivationPaths from '@salesforce/apex/MarketingDictionaryManagerController.saveActivationPaths';
import saveScoringModel from '@salesforce/apex/MarketingDictionaryManagerController.saveScoringModel';
import deleteDictionaryRecord from '@salesforce/apex/MarketingDictionaryManagerController.deleteDictionaryRecord';
import getCampaignTiers from '@salesforce/apex/MarketingDictionaryManagerController.getCampaignTiers';
import saveCampaignTier from '@salesforce/apex/MarketingDictionaryManagerController.saveCampaignTier';
import deleteCampaignTier from '@salesforce/apex/MarketingDictionaryManagerController.deleteCampaignTier';
import getProductFamilyDependencies from '@salesforce/apex/MarketingDictionaryController.getProductFamilyDependencies';
import getProductFamilyByRecordType from '@salesforce/apex/MarketingDictionaryController.getProductFamilyByRecordType';
import getProductFamilyCustomerTypes from '@salesforce/apex/MarketingDictionaryController.getProductFamilyCustomerTypes';
import getFamilyOfNeedsCustomerTypes from '@salesforce/apex/MarketingDictionaryController.getFamilyOfNeedsCustomerTypes';
import getProductOfferingCatalogue from '@salesforce/apex/MarketingDictionaryManagerController.getProductOfferingCatalogue';
import getData360DmoOptions from '@salesforce/apex/MarketingDictionaryManagerController.getData360DmoOptions';
import healCampaignOfferingLabels from '@salesforce/apex/MarketingDictionaryController.healCampaignOfferingLabels';
import {
    runDictionaryDeleteWithDependencyCheck,
    runBulkDictionaryDeleteWithDependencyCheck,
    runCampaignTierDeleteWithDependencyCheck,
    combineBlockedReports,
    isDependencyBlockedMessage,
    fetchDictionaryDeleteReport,
    fetchCampaignTierDeleteReport,
    reportHasDependencies
} from 'c/marketingDictionaryDeleteHelper';
import {
    TIER_ATTR_FIELDS,
    TIER_EXCL_FIELDS,
    buildTierAttrRows,
    buildTierExclusionChips,
    buildTierTypeChips
} from 'c/nbaTierConfig';

const SLDS_ICON_PATTERN = /^(utility|action|standard|doctype|custom):[a-zA-Z0-9_-]+$/;

const EMPTY_CAMPAIGN_TYPE    = () => ({
    Name: '',
    Dictionary_Sub_Type__c: 'Campaign Type',
    Include_In_Emergency__c: false,
    Campaign_Type_Icon__c: ''
});

const EMPTY_CAMPAIGN_GROUP   = () => ({
    Name: '',
    Dictionary_Sub_Type__c: 'Campaign Group',
    Campaign_Type_Dict__c: null,
    Timing_Evaluation_Type__c: '',
    Is_Active__c: true
});

const TIMING_EVALUATION_OPTIONS = [
    { label: 'Duration (Days)', value: 'Duration' },
    { label: 'Validity (Days)', value: 'Validity' }
];
const EMPTY_TOPIC_GROUP      = () => ({ Name: '', Dictionary_Sub_Type__c: 'Topic Group' });
const EMPTY_TOPIC            = () => ({
    Name: '',
    Dictionary_Sub_Type__c: 'Topic',
    Topic_Group_Dict__c: null,
    Topic_Description__c: '',
    Impact_Campaign_Score_Logic__c: false
});
const IMPACT_SCORE_LOGIC_HELP =
    'All Campaigns Associated with Topics marked with this flag will be considered for Customer Propensity Recount Logic in Data360 Transformation';
const BULK_KEEP_GROUP = '__keep__';
const EMPTY_PATH             = () => ({ Name: '', Dictionary_Sub_Type__c: 'Activation Path', Is_Active__c: true, Distribution_Percent__c: 0, Audience_Type_Dict__c: null, Path_Description__c: '' });
const EMPTY_SALES_PROCESS    = () => ({ Name: '', Dictionary_Sub_Type__c: 'Sales Process Type', Topic_Description__c: '' });
const EMPTY_MODEL_GROUP      = () => ({ Name: '', Dictionary_Sub_Type__c: 'Scoring Model Group' });
const EMPTY_TIER             = () => ({
    Tier_Number__c: null, Description__c: '', Supported_Campaign_Types__c: '',
    Override_Random_Activation_Path__c: '', Honor_Marketing_Consents__c: '',
    Includes_Control_Group__c: '', Honors_Channel_Cooldowns__c: '',
    Honors_Product_Eligibility__c: '', Allows_Random_Copy_Assignment__c: '',
    Excl_Other_Marketing_Activations__c: false,
    Excl_Campaign_Groups__c: false,
    Excl_Manual_Suppressions__c: false
});
const EMPTY_SCORING = () => ({
    Name: '',
    Dictionary_Sub_Type__c: 'Scoring Model',
    Version__c: 1,
    Model_Id__c: '',
    Topic_Description__c: '',
    Scoring_Model_Group_Dict__c: null,
    Assigned_Topic_Dict__c: null,
    Scoring_Model_Source_System__c: '',
    Data360_DMO__c: '',
    Offering_Type__c: 'Product Family',
    Product_Family__c: '',
    Family_of_Needs__c: '',
    Model_Expiration_Date__c: null,
    Is_Active__c: false
});

const OFFERING_TYPES = [
    { label: 'Product Family', value: 'Product Family' },
    { label: 'Family of Needs', value: 'Family of Needs' }
];

const SCORING_SOURCE_SYSTEMS = [
    { label: 'GCP', value: 'GCP' },
    { label: 'Salesforce (Einstein)', value: 'Salesforce (Einstein)' }
];

export default class MarketingDictionaryCampaignTab extends LightningElement {

    @track isLoading = true;
    @track isSaving = false;

    @track isCampaignTypeModalOpen = false;
    @track isCampaignGroupModalOpen = false;
    @track isScoringModalOpen = false;
    @track isExpireConfirmOpen = false;
    @track isModelGroupModalOpen = false;
    @track isTierModalOpen = false;
    @track isTopicGroupModalOpen = false;
    @track isTopicModalOpen = false;
    @track isPathModalOpen = false;
    @track isSalesProcessTypeModalOpen = false;
    @track isDeleteModalOpen = false;

    @track editCampaignType = EMPTY_CAMPAIGN_TYPE();
    @track editCampaignGroup = EMPTY_CAMPAIGN_GROUP();
    @track editScoring = EMPTY_SCORING();
    @track editModelGroup = EMPTY_MODEL_GROUP();
    @track editTier = EMPTY_TIER();
    @track editTopicGroup = EMPTY_TOPIC_GROUP();
    @track editTopic = EMPTY_TOPIC();
    @track editPath = EMPTY_PATH();
    @track editSalesProcessType = EMPTY_SALES_PROCESS();

    @track scoringAsNewMaster = true;
    @track scoringNameLocked = false;
    @track data360DmoOptions = [];

    @track productFamilyOptions = [];
    @track familyOfNeedsOptions = [];
    @track groupedProductFamilyOptions = [];
    @track selectAllProductFamilies = false;
    @track selectAllFamilyOfNeeds = false;
    @track pfFilterCustomerTypes = [];
    @track pfFilterRecordTypes = [];
    @track fonFilterCustomerTypes = [];

    rawProductFamilies = []; // [{ Id, Name, ... }]
    rawFamilyOfNeeds = [];
    productFamilyById = {};
    familyOfNeedsById = {};
    productFamilyToFoN = {};
    fonToProductFamilies = {};
    productFamilyByRecordType = {};
    productFamilyCustomerTypes = {};
    fonCustomerTypes = {};

    @track topicSearch = '';
    @track selectedTopicGroupId = null;
    @track selectedTopicIds = [];
    @track isTopicBulkModalOpen = false;
    @track bulkTopicGroup = BULK_KEEP_GROUP;
    @track bulkTopicImpact = false;
    @track dependencyReport = null;
    _bulkTopicImpactTouched = false;
    @track scoringSearch = '';
    @track activeSubTab = 'campaignTypes';
    @track _localPaths = [];

    /** Scoring Models table: expand / sort / multi-select */
    @track expandedScoringMasters = {};
    @track selectedScoringIds = [];
    @track scoringSortField = 'Name';
    @track scoringSortDir = 'asc';

    deleteTargetName = '';
    _deleteId = null;
    _deleteType = null;
    _deleteIds = null; // bulk scoring delete


    _wiredCampaignResult;
    _wiredTiersResult;
    _allRecords = [];
    _allTiers = [];

    connectedCallback() {
        this._loadOfferingOptions();
        this._loadData360DmoOptions();
        // One-shot: migrate Campaign display fields that still show dictionary Ids → Names.
        healCampaignOfferingLabels().catch(() => {});
    }

    handleSubTabClick(e) {
        this.activeSubTab = e.currentTarget.dataset.tab;
        if (this.activeSubTab === 'scorings') {
            // Refresh catalogue so Product Family / FoN renames show immediately.
            this._loadOfferingOptions();
            this._loadData360DmoOptions();
        }
    }

    _loadOfferingOptions() {
        Promise.all([
            getProductOfferingCatalogue().catch(() => []),
            getProductFamilyDependencies().catch(() => ({})),
            getProductFamilyByRecordType().catch(() => ({})),
            getProductFamilyCustomerTypes().catch(() => ({})),
            getFamilyOfNeedsCustomerTypes().catch(() => ({}))
        ]).then(([catalogue, deps, byRt, pfCts, fonCts]) => {
            const rows = catalogue || [];
            this.rawProductFamilies = rows.filter(r => r.Dictionary_Sub_Type__c === 'Product Family');
            this.rawFamilyOfNeeds = rows.filter(r => r.Dictionary_Sub_Type__c === 'Family of Needs');

            this.productFamilyById = {};
            this.rawProductFamilies.forEach(r => { this.productFamilyById[r.Id] = r; });
            this.familyOfNeedsById = {};
            this.rawFamilyOfNeeds.forEach(r => { this.familyOfNeedsById[r.Id] = r; });

            this.productFamilyToFoN = deps || {};
            this.productFamilyByRecordType = byRt || {};
            this.productFamilyCustomerTypes = pfCts || {};
            this.fonCustomerTypes = fonCts || {};

            const inverseMap = {};
            for (const [family, related] of Object.entries(this.productFamilyToFoN)) {
                (related || []).forEach(fon => {
                    if (!inverseMap[fon]) inverseMap[fon] = [];
                    if (!inverseMap[fon].includes(family)) inverseMap[fon].push(family);
                });
            }
            this.fonToProductFamilies = inverseMap;
            this._rebuildOfferingOptionLists();
        });
    }

    _loadData360DmoOptions() {
        getData360DmoOptions()
            .then(rows => {
                const opts = (rows || []).map(r => ({
                    label: r.label,
                    value: r.value
                }));
                // Keep a currently saved value selectable even if not in catalogue.
                const current = this.editScoring?.Data360_DMO__c;
                if (current && !opts.some(o => o.value === current)) {
                    opts.unshift({ label: current, value: current });
                }
                this.data360DmoOptions = opts;
            })
            .catch(() => { this.data360DmoOptions = []; });
    }

    _idSafe(prefix, value) {
        return `${prefix}-${String(value).replace(/[^a-zA-Z0-9]/g, '-')}`;
    }

    _isSalesforceId(token) {
        return typeof token === 'string' && (token.length === 15 || token.length === 18)
            && /^[a-zA-Z0-9]+$/.test(token);
    }

    /** Resolve stored tokens (Ids preferred, legacy Names supported) to option Ids. */
    _resolveStoredOfferingTokens(raw, byId, byName) {
        const selected = new Set();
        this._parseSemiList(raw).forEach(token => {
            if (this._isSalesforceId(token) && byId[token]) {
                selected.add(token);
            } else if (byName[token]) {
                selected.add(byName[token].Id || byName[token].value);
            }
        });
        return selected;
    }

    _rebuildOfferingOptionLists() {
        const pfByName = {};
        this.rawProductFamilies.forEach(r => { pfByName[r.Name] = r; });
        const fonByName = {};
        this.rawFamilyOfNeeds.forEach(r => { fonByName[r.Name] = r; });

        const checkedPf = this._resolveStoredOfferingTokens(
            this.editScoring?.Product_Family__c,
            this.productFamilyById,
            pfByName
        );
        const checkedFon = this._resolveStoredOfferingTokens(
            this.editScoring?.Family_of_Needs__c,
            this.familyOfNeedsById,
            fonByName
        );

        this.productFamilyOptions = this.rawProductFamilies.map(rec => {
            const name = rec.Name;
            return {
                label: name,
                value: rec.Id, // Id SSOT
                name,
                checked: checkedPf.has(rec.Id),
                inputId: this._idSafe('scoring-pf', rec.Id),
                fons: this.productFamilyToFoN[name] || (
                    rec.Related_Family_of_Needs__r?.Name ? [rec.Related_Family_of_Needs__r.Name] : []
                ),
                customerTypes: this.productFamilyCustomerTypes[name] || []
            };
        });
        this.selectAllProductFamilies = this.productFamilyOptions.length > 0
            && this.productFamilyOptions.every(o => o.checked);

        this.familyOfNeedsOptions = this.rawFamilyOfNeeds.map(rec => {
            const name = rec.Name;
            return {
                label: name,
                value: rec.Id,
                name,
                checked: checkedFon.has(rec.Id),
                inputId: this._idSafe('scoring-fon', rec.Id),
                families: this.fonToProductFamilies[name] || [],
                customerTypes: this.fonCustomerTypes[name] || []
            };
        });
        this.selectAllFamilyOfNeeds = this.familyOfNeedsOptions.length > 0
            && this.familyOfNeedsOptions.every(o => o.checked);

        this._buildGroupedProductFamilies();
    }

    _buildGroupedProductFamilies() {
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

    get layoutClass() {
        return 'vtab-layout';
    }

    get showCampaignNavigation() {
        return true;
    }

    get isTab() {
        return {
            campaignTypes: this.activeSubTab === 'campaignTypes',
            campaignGroups: this.activeSubTab === 'campaignGroups',
            scorings: false,
            tiers: this.activeSubTab === 'tiers',
            topics: this.activeSubTab === 'topics',
            activationPaths: this.activeSubTab === 'activationPaths',
            salesProcessTypes: this.activeSubTab === 'salesProcessTypes',
        };
    }

    get vtabClass() {
        const base = 'vtab-item';
        const active = `${base} vtab-item_active`;
        return {
            campaignTypes: this.activeSubTab === 'campaignTypes' ? active : base,
            campaignGroups: this.activeSubTab === 'campaignGroups' ? active : base,
            scorings: this.activeSubTab === 'scorings' ? active : base,
            tiers: this.activeSubTab === 'tiers' ? active : base,
            topics: this.activeSubTab === 'topics' ? active : base,
            activationPaths: this.activeSubTab === 'activationPaths' ? active : base,
            salesProcessTypes: this.activeSubTab === 'salesProcessTypes' ? active : base,
        };
    }

    get vtabSelected() {
        return {
            campaignTypes: this.activeSubTab === 'campaignTypes',
            campaignGroups: this.activeSubTab === 'campaignGroups',
            scorings: this.activeSubTab === 'scorings',
            tiers: this.activeSubTab === 'tiers',
            topics: this.activeSubTab === 'topics',
            activationPaths: this.activeSubTab === 'activationPaths',
            salesProcessTypes: this.activeSubTab === 'salesProcessTypes',
        };
    }

    @wire(getCampaignRecords)
    wiredCampaign(result) {
        this._wiredCampaignResult = result;
        this.isLoading = false;
        if (result.data) {
            this._allRecords = result.data;
            this._syncLocalPaths();
            this._ensureSelectedTopicGroup();
        } else if (result.error) {
            this._showToast('Error', 'Failed to load campaign records.', 'error');
        }
    }

    // Audience types come from the Person section, so activation paths can point at them by Id.
    @track _personRecords = [];

    @wire(getPersonRecords)
    wiredPersonRecords({ data }) {
        if (data) this._personRecords = data;
    }

    @wire(getCampaignTiers)
    wiredTiers(result) {
        this._wiredTiersResult = result;
        if (result.data) { this._allTiers = result.data; }
        else if (result.error) {
            const detail = result.error?.body?.message || result.error?.message || '';
            this._showToast(
                'Error',
                detail ? `Failed to load tiers: ${detail}` : 'Failed to load tiers.',
                'error'
            );
        }
    }

    _syncLocalPaths() {
        const serverPaths = this._allRecords.filter(r => r.Dictionary_Sub_Type__c === 'Activation Path');
        this._localPaths = serverPaths.map(p => ({ ...p }));
    }

    get campaignTypes() {
        return this._allRecords
            .filter(r => r.Dictionary_Sub_Type__c === 'Campaign Type')
            .map(ct => {
                const iconName = String(ct.Campaign_Type_Icon__c || '').trim();
                return {
                    ...ct,
                    iconName,
                    hasIcon: SLDS_ICON_PATTERN.test(iconName)
                };
            });
    }
    get hasCampaignTypes() { return this.campaignTypes.length > 0; }
    get campaignTypeCount() { return this.campaignTypes.length; }
    get campaignTypeModalTitle() {
        return this.editCampaignType.Id ? 'Edit Campaign Activation Type' : 'Add Campaign Activation Type';
    }

    get campaignTypeIconInput() {
        return String(this.editCampaignType.Campaign_Type_Icon__c || '').trim();
    }

    get showCampaignTypeIconPreview() {
        return !!this.campaignTypeIconInput;
    }

    get campaignTypeIconIsValid() {
        return SLDS_ICON_PATTERN.test(this.campaignTypeIconInput);
    }

    get campaignTypeIconPreviewMessage() {
        return this.campaignTypeIconIsValid ? '' : '(no icon found)';
    }

    get allCampaignGroups() { return this._allRecords.filter(r => r.Dictionary_Sub_Type__c === 'Campaign Group'); }

    get campaignGroupRows() {
        const typeNameById = {};
        this.campaignTypes.forEach(ct => { typeNameById[ct.Id] = ct.Name; });
        return this.allCampaignGroups
            .map(g => {
                const timing = g.Timing_Evaluation_Type__c;
                return {
                    ...g,
                    activationTypeName: g.Campaign_Type_Dict__r?.Name || typeNameById[g.Campaign_Type_Dict__c] || '—',
                    timingLabel: timing === 'Duration'
                        ? 'Duration (Days)'
                        : timing === 'Validity'
                            ? 'Validity (Days)'
                            : '—'
                };
            })
            .sort((a, b) => String(a.Name || '').localeCompare(String(b.Name || '')));
    }
    get hasCampaignGroups() { return this.campaignGroupRows.length > 0; }
    get campaignGroupCount() { return this.campaignGroupRows.length; }
    get timingEvaluationOptions() { return TIMING_EVALUATION_OPTIONS; }

    get campaignTypeOptions() {
        return this.campaignTypes.map(ct => ({ label: ct.Name, value: ct.Id }));
    }
    get campaignGroupModalTitle() { return this.editCampaignGroup.Id ? 'Edit Campaign Group' : 'Add Campaign Group'; }

    get scoringModelGroups() {
        return this._allRecords.filter(r => r.Dictionary_Sub_Type__c === 'Scoring Model Group');
    }
    get hasScoringModelGroups() { return this.scoringModelGroups.length > 0; }
    get scoringModelGroupOptions() {
        return this.scoringModelGroups.map(g => ({ label: g.Name, value: g.Id }));
    }
    get modelGroupModalTitle() {
        return this.editModelGroup.Id ? 'Edit Model Group' : 'Add Model Group';
    }

    get allScorings() {
        return this._allRecords.filter(r => r.Dictionary_Sub_Type__c === 'Scoring Model');
    }
    get scoringsCount() { return this.allScorings.length; }
    get hasScorings() { return this._filteredScoringVersions.length > 0; }

    /** Flat filtered version rows (search only). */
    get _filteredScoringVersions() {
        const q = (this.scoringSearch || '').toLowerCase();
        const rows = this.allScorings.map(r => this._formatScoringRow(r));
        if (!q) return rows;
        return rows.filter(r =>
            (r.Name || '').toLowerCase().includes(q) ||
            (r.Model_Id__c || '').toLowerCase().includes(q) ||
            (r.groupName || '').toLowerCase().includes(q) ||
            (r.topicName || '').toLowerCase().includes(q) ||
            (r.Topic_Description__c || '').toLowerCase().includes(q)
        );
    }

    /**
     * Master rows (one per model Name) with nested version children.
     * Collapsed by default; entire master row toggles expansion.
     */
    get scoringMasterRows() {
        const byName = {};
        for (const row of this._filteredScoringVersions) {
            const key = row.Name || '(unnamed)';
            if (!byName[key]) byName[key] = [];
            byName[key].push(row);
        }

        const masters = Object.keys(byName).map(name => {
            const versions = [...byName[name]].sort((a, b) =>
                (Number(b.Version__c) || 0) - (Number(a.Version__c) || 0)
            );
            const latest = versions[0] || {};
            const versionIds = versions.map(v => v.Id);
            const selectedCount = versionIds.filter(id => this.selectedScoringIds.includes(id)).length;
            const allSelected = versionIds.length > 0 && selectedCount === versionIds.length;
            const someSelected = selectedCount > 0 && !allSelected;
            const isExpanded = !!this.expandedScoringMasters[name];

                    const childRows = versions.map(v => ({
                ...v,
                statusLabel: v.Is_Active__c ? 'Active' : 'Inactive',
                statusBadgeClass: v.Is_Active__c ? 'slds-badge cd-badge-active' : 'slds-badge slds-badge_lightest',
                isSelected: this.selectedScoringIds.includes(v.Id),
                rowClass: this.selectedScoringIds.includes(v.Id)
                    ? 'slds-hint-parent scoring-child-row scoring-row-selected'
                    : 'slds-hint-parent scoring-child-row'
            }));

            const activeCount = versions.filter(v => v.Is_Active__c).length;
            let statusLabel = 'Inactive';
            let statusBadgeClass = 'slds-badge slds-badge_lightest';
            if (activeCount === versions.length) {
                statusLabel = 'Active';
                statusBadgeClass = 'slds-badge cd-badge-active';
            } else if (activeCount > 0) {
                statusLabel = `${activeCount} active`;
                statusBadgeClass = 'slds-badge cd-badge-dpc';
            }

            return {
                key: name,
                name,
                versionCount: versions.length,
                versionCountLabel: `${versions.length} version${versions.length !== 1 ? 's' : ''}`,
                groupName: latest.groupName || '—',
                topicName: latest.topicName || '—',
                offeringLabel: latest.offeringLabel || '—',
                offeringValuesShort: latest.offeringValuesShort || '—',
                statusLabel,
                statusBadgeClass,
                latestId: latest.Id,
                sortName: name,
                sortVersions: versions.length,
                sortGroup: latest.groupName || '',
                sortTopic: latest.topicName || '',
                sortOffering: `${latest.offeringLabel || ''} ${latest.offeringValuesShort || ''}`,
                sortExpires: latest.Model_Expiration_Date__c || '',
                sortStatus: activeCount,
                isExpanded,
                chevronIcon: isExpanded ? 'utility:chevrondown' : 'utility:chevronright',
                isSelected: allSelected,
                isIndeterminate: someSelected,
                checkboxTitle: allSelected
                    ? 'Deselect all versions'
                    : 'Select all versions',
                rowClass: [
                    'slds-hint-parent scoring-master-row',
                    isExpanded ? 'scoring-master-row_expanded' : '',
                    allSelected || someSelected ? 'scoring-row-selected' : ''
                ].filter(Boolean).join(' '),
                versions: childRows
            };
        });

        return this._sortScoringMasters(masters);
    }

    get scoringTableRows() {
        const dir = this.scoringSortDir === 'desc' ? -1 : 1;
        const field = this.scoringSortField;
        const valueOf = (row) => {
            if (field === 'ModelId') return Number(row.Model_Id__c) || 0;
            if (field === 'Group') return row.groupName || '';
            if (field === 'Topic') return row.topicName || '';
            if (field === 'Offering') return `${row.offeringLabel || ''} ${row.offeringValuesShort || ''}`;
            if (field === 'Expires') return row.Model_Expiration_Date__c || '';
            if (field === 'Status') return row.Is_Active__c ? 1 : 0;
            return row.Name || '';
        };
        return [...this._filteredScoringVersions]
            .sort((a, b) => {
                const av = valueOf(a);
                const bv = valueOf(b);
                if (typeof av === 'number' && typeof bv === 'number') return (av - bv) * dir;
                return String(av).localeCompare(String(bv), undefined, { sensitivity: 'base' }) * dir;
            })
            .map(row => ({
                ...row,
                rowKey: row.Id,
                isSelected: this.selectedScoringIds.includes(row.Id),
                statusLabel: row.Is_Active__c ? 'Active' : 'Inactive',
                statusBadgeClass: row.Is_Active__c ? 'slds-badge cd-badge-active' : 'slds-badge slds-badge_lightest',
                rowClass: this.selectedScoringIds.includes(row.Id)
                    ? 'slds-hint-parent scoring-row-selected'
                    : 'slds-hint-parent'
            }));
    }

    get scoringSortHeaders() {
        const cols = [
            { field: 'Name', label: 'Model Name', sortable: true, widthClass: 'scoring-col-name' },
            { field: 'ModelId', label: 'Model ID', sortable: true, widthClass: 'scoring-col-modelid' },
            { field: 'Group', label: 'Group', sortable: true, widthClass: 'scoring-col-group' },
            { field: 'Topic', label: 'Topic', sortable: true, widthClass: 'scoring-col-topic' },
            { field: 'Offering', label: 'Offering', sortable: true, widthClass: 'scoring-col-offering' },
            { field: 'Expires', label: 'Expires', sortable: true, widthClass: 'scoring-col-expires' },
            { field: 'Status', label: 'Status', sortable: true, widthClass: 'scoring-col-status' }
        ];
        return cols.map(c => {
            const active = this.scoringSortField === c.field;
            return {
                ...c,
                thClass: [
                    c.widthClass,
                    c.sortable ? 'scoring-th-sortable' : ''
                ].filter(Boolean).join(' '),
                ariaSort: !c.sortable ? 'none' : (active
                    ? (this.scoringSortDir === 'asc' ? 'ascending' : 'descending')
                    : 'none'),
                showSortIcon: c.sortable && active,
                sortIcon: this.scoringSortDir === 'asc' ? 'utility:arrowup' : 'utility:arrowdown'
            };
        });
    }

    get scoringSelectedCount() {
        return this.selectedScoringIds.length;
    }

    get hasScoringSelection() {
        return this.selectedScoringIds.length > 0;
    }

    get isAllVisibleScoringsSelected() {
        const ids = this._visibleScoringVersionIds();
        return ids.length > 0 && ids.every(id => this.selectedScoringIds.includes(id));
    }

    get isSomeVisibleScoringsSelected() {
        const ids = this._visibleScoringVersionIds();
        const n = ids.filter(id => this.selectedScoringIds.includes(id)).length;
        return n > 0 && n < ids.length;
    }

    get scoringSelectAllTitle() {
        return this.isAllVisibleScoringsSelected ? 'Deselect all' : 'Select all';
    }

    /** @deprecated Prefer scoringMasterRows — kept for any residual callers */
    get filteredScorings() {
        return this._filteredScoringVersions;
    }

    get scoringMasterCount() {
        return new Set(this.allScorings.map(r => r.Name)).size;
    }

    get scoringCountLabel() {
        const shown = this._filteredScoringVersions.length;
        const total = this.scoringsCount;
        if (shown === total) return `${total} model definition${total !== 1 ? 's' : ''}`;
        return `Showing ${shown} of ${total} model definitions`;
    }

    _visibleScoringVersionIds() {
        return this._filteredScoringVersions.map(row => row.Id);
    }

    _sortScoringMasters(masters) {
        const field = this.scoringSortField || 'Name';
        const dir = this.scoringSortDir === 'desc' ? -1 : 1;
        const keyFn = {
            Name: m => m.sortName,
            Versions: m => m.sortVersions,
            Group: m => m.sortGroup,
            Topic: m => m.sortTopic,
            Offering: m => m.sortOffering,
            Expires: m => m.sortExpires,
            Status: m => m.sortStatus
        }[field] || (m => m.sortName);

        return [...masters].sort((a, b) => {
            const av = keyFn(a);
            const bv = keyFn(b);
            if (typeof av === 'number' && typeof bv === 'number') {
                return (av - bv) * dir;
            }
            return String(av).localeCompare(String(bv), undefined, { sensitivity: 'base' }) * dir;
        });
    }

    get scoringModelModalTitle() {
        return this.editScoring.Id ? `Edit Model Definition — ${this.editScoring.Name}` : 'Add Model Definition';
    }

    get computedModelIdPreview() {
        if (this.editScoring.Id && this.editScoring.Model_Id__c) return this.editScoring.Model_Id__c;
        return this._nextModelId();
    }

    get expireNowDisabled() {
        return this.editScoring.Is_Active__c !== true;
    }

    _nextModelId() {
        let maxId = 0;
        for (const row of this.allScorings) {
            const raw = String(row.Model_Id__c || '').trim();
            if (/^\d+$/.test(raw)) maxId = Math.max(maxId, Number(raw));
        }
        return String(maxId + 1);
    }

    get offeringTypeOptions() {
        return OFFERING_TYPES.map(o => ({
            ...o,
            uniqueId: `scoring-offering-${o.value.replace(/\s+/g, '-')}`,
            isChecked: this.editScoring.Offering_Type__c === o.value
        }));
    }

    get scoringSourceSystemOptions() {
        return SCORING_SOURCE_SYSTEMS;
    }

    get hasData360DmoCatalogue() {
        return this.data360DmoOptions.length > 0;
    }

    get isScoringOfferingProductFamily() {
        return this.editScoring.Offering_Type__c === 'Product Family';
    }
    get isScoringOfferingFamilyOfNeeds() {
        return this.editScoring.Offering_Type__c === 'Family of Needs';
    }

    get customerTypeFilterOptions() {
        const types = new Set();
        Object.values(this.productFamilyCustomerTypes || {}).forEach(arr => (arr || []).forEach(ct => types.add(ct)));
        return [...types].sort().map(ct => ({
            label: ct,
            value: ct,
            className: `pf-filter-pill ${this.pfFilterCustomerTypes.includes(ct) ? 'pf-filter-pill-active' : ''}`
        }));
    }

    get recordTypeFilterBadgeOptions() {
        return Object.keys(this.productFamilyByRecordType || {}).sort().map(rt => ({
            label: rt,
            value: rt,
            className: `pf-filter-pill ${this.pfFilterRecordTypes.includes(rt) ? 'pf-filter-pill-active' : ''}`
        }));
    }

    get fonCustomerTypeFilterOptions() {
        const types = new Set();
        Object.values(this.fonCustomerTypes || {}).forEach(arr => (arr || []).forEach(ct => types.add(ct)));
        return [...types].sort().map(ct => ({
            label: ct,
            value: ct,
            className: `pf-filter-pill ${this.fonFilterCustomerTypes.includes(ct) ? 'pf-filter-pill-active' : ''}`
        }));
    }

    get filteredGroupedProductFamilyOptions() {
        if (!this.pfFilterCustomerTypes.length && !this.pfFilterRecordTypes.length) {
            return this.groupedProductFamilyOptions;
        }
        const result = [];
        for (const group of this.groupedProductFamilyOptions) {
            if (this.pfFilterRecordTypes.length && !this.pfFilterRecordTypes.includes(group.recordType)) {
                continue;
            }
            const items = group.items.filter(pf => {
                if (!this.pfFilterCustomerTypes.length) return true;
                const types = this.productFamilyCustomerTypes[pf.name] || [];
                return this.pfFilterCustomerTypes.some(ct => types.includes(ct));
            });
            if (items.length) {
                result.push({ recordType: group.recordType, items });
            }
        }
        return result;
    }

    get filteredFamilyOfNeedsOptions() {
        if (!this.fonFilterCustomerTypes.length) return this.familyOfNeedsOptions;
        return this.familyOfNeedsOptions.filter(fon => {
            const types = this.fonCustomerTypes[fon.name] || [];
            return this.fonFilterCustomerTypes.some(ct => types.includes(ct));
        });
    }

    get scoringCreatedByLine() {
        const name = this.editScoring.CreatedBy?.Name
            || this.editScoring.CreatedByName
            || '—';
        const when = this._formatDateTime(this.editScoring.CreatedDate);
        return `${name}, ${when}`;
    }

    get scoringLastModifiedByLine() {
        const name = this.editScoring.LastModifiedBy?.Name
            || this.editScoring.LastModifiedByName
            || this.editScoring.CreatedBy?.Name
            || this.editScoring.CreatedByName
            || '—';
        const when = this._formatDateTime(
            this.editScoring.LastModifiedDate || this.editScoring.CreatedDate
        );
        return `${name}, ${when}`;
    }

    get showScoringAuditFields() {
        return !!this.editScoring.Id;
    }

    get scoringStatusLabel() {
        return this.editScoring.Is_Active__c ? 'Active' : 'Inactive';
    }

    get scoringStatusBadgeClass() {
        return this.editScoring.Is_Active__c
            ? 'slds-badge cd-badge-active'
            : 'slds-badge slds-badge_lightest';
    }

    get scoringActivationHint() {
        const missing = this._scoringActivationMissingFields();
        return missing.length ? `Complete required fields: ${missing.join(', ')}` : '';
    }

    get canActivateScoring() {
        return this._scoringActivationMissingFields().length === 0;
    }

    get scoringSaveButtonLabel() {
        return 'Save';
    }

    /** Fields required to save a model definition. */
    _scoringActivationMissingFields() {
        const missing = [];
        const s = this.editScoring || {};
        if (!(s.Name || '').trim()) missing.push('Model Name');
        if (!this.computedModelIdPreview) missing.push('Model ID');
        if (!s.Scoring_Model_Group_Dict__c) missing.push('Model Group');
        if (!s.Assigned_Topic_Dict__c) missing.push('Model Topic');
        if (!s.Offering_Type__c) {
            missing.push('Offering Type');
        } else if (s.Offering_Type__c === 'Product Family'
            && !this._parseSemiList(s.Product_Family__c).length) {
            missing.push('Product Family selection');
        } else if (s.Offering_Type__c === 'Family of Needs'
            && !this._parseSemiList(s.Family_of_Needs__c).length) {
            missing.push('Family of Needs selection');
        }
        return missing;
    }

    _formatScoringRow(r) {
        const offeringValues = r.Offering_Type__c === 'Product Family'
            ? (r.Product_Family__c || '')
            : (r.Family_of_Needs__c || '');
        const byId = r.Offering_Type__c === 'Product Family'
            ? this.productFamilyById
            : this.familyOfNeedsById;
        return {
            ...r,
            groupName: r.Scoring_Model_Group_Dict__r?.Name || '—',
            topicName: r.Assigned_Topic_Dict__r?.Name || '—',
            offeringLabel: r.Offering_Type__c || '—',
            offeringValuesShort: this._formatOfferingLabels(offeringValues, byId),
            createdDisplay: this._formatDateTime(r.CreatedDate),
            modifiedDisplay: this._formatDateTime(r.LastModifiedDate),
            createdByName: r.CreatedBy?.Name || '—',
            expirationDisplay: r.Model_Expiration_Date__c || '—',
            activeLabel: r.Is_Active__c ? 'Active' : 'Inactive'
        };
    }

    /** Resolve stored Ids (or legacy Names) to current dictionary labels. */
    _formatOfferingLabels(raw, byId) {
        if (!raw) return '—';
        const labels = this._parseSemiList(raw).map(token => {
            if (this._isSalesforceId(token) && byId[token]?.Name) {
                return byId[token].Name;
            }
            // Legacy name storage, or Id not yet loaded
            return token;
        }).filter(Boolean);
        if (labels.length === 0) return '—';
        if (labels.length <= 2) return labels.join(', ');
        return `${labels.length} selected`;
    }

    _formatDateTime(value) {
        if (!value) return '—';
        try {
            return new Date(value).toLocaleString();
        } catch (e) {
            return String(value);
        }
    }

    _parseSemiList(raw) {
        return (raw || '').split(';').map(s => s.trim()).filter(Boolean);
    }

    _syncOfferingChecksFromEdit() {
        this._rebuildOfferingOptionLists();
    }

    _persistProductFamilySelection() {
        this.editScoring = {
            ...this.editScoring,
            Product_Family__c: this.productFamilyOptions.filter(o => o.checked).map(o => o.value).join('; ')
        };
        this.selectAllProductFamilies = this.productFamilyOptions.length > 0
            && this.productFamilyOptions.every(o => o.checked);
        this._buildGroupedProductFamilies();
    }

    _persistFonSelection() {
        this.editScoring = {
            ...this.editScoring,
            Family_of_Needs__c: this.familyOfNeedsOptions.filter(o => o.checked).map(o => o.value).join('; ')
        };
        this.selectAllFamilyOfNeeds = this.familyOfNeedsOptions.length > 0
            && this.familyOfNeedsOptions.every(o => o.checked);
    }

    get hasTiers() { return this._allTiers.length > 0; }
    get tierCount() { return this._allTiers.length; }
    get tierModalTitle() { return this.editTier.Id ? `Edit Tier ${this.editTier.Tier_Number__c}` : 'Add Tier'; }

    get tiers() {
        return this._allTiers.map(t => {
            const attrRows = buildTierAttrRows(t);
            const exclusionChips = buildTierExclusionChips(t);
            const typeChips = buildTierTypeChips(t);
            return {
                ...t,
                attrRows,
                exclusionChips,
                hasExclusions: exclusionChips.length > 0,
                typeChips,
                hasTypes: typeChips.length > 0
            };
        });
    }

    get tierAttrFields() {
        return TIER_ATTR_FIELDS.map(af => ({ ...af, value: this.editTier[af.field] || '' }));
    }

    get tierExclusionFields() {
        return TIER_EXCL_FIELDS.map(ef => ({ ...ef, checked: !!this.editTier[ef.field] }));
    }

    get allExclusionsSelected() {
        return TIER_EXCL_FIELDS.every(ef => !!this.editTier[ef.field]);
    }

    get someExclusionsSelected() {
        const checked = TIER_EXCL_FIELDS.filter(ef => !!this.editTier[ef.field]).length;
        return checked > 0 && checked < TIER_EXCL_FIELDS.length;
    }

    get campaignTypeCheckboxes() {
        const selected = (this.editTier.Supported_Campaign_Types__c || '')
            .split(',').map(s => s.trim()).filter(Boolean);
        return this.campaignTypes.map(ct => ({
            name: ct.Name,
            checked: selected.includes(ct.Name)
        }));
    }

    get topicGroups() { return this._allRecords.filter(r => r.Dictionary_Sub_Type__c === 'Topic Group'); }
    get hasTopicGroups() { return this.topicGroups.length > 0; }
    get topicGroupModalTitle() { return this.editTopicGroup.Id ? 'Edit Topic Group' : 'Add Topic Group'; }
    get topicGroupOptions() {
        const opts = this.topicGroups.map(g => ({ label: g.Name, value: g.Id }));
        return [{ label: '— None —', value: '' }, ...opts];
    }

    get selectedTopicGroup() {
        return this.topicGroups.find(g => g.Id === this.selectedTopicGroupId) || null;
    }
    get hasSelectedTopicGroup() {
        return !!this.selectedTopicGroup;
    }
    get topicGroupTabs() {
        const counts = {};
        this.allTopics.forEach(t => {
            const gid = t.Topic_Group_Dict__c;
            if (gid) counts[gid] = (counts[gid] || 0) + 1;
        });
        return this.topicGroups.map(g => {
            const selected = g.Id === this.selectedTopicGroupId;
            return {
                id: g.Id,
                name: g.Name,
                count: counts[g.Id] || 0,
                selected,
                tabClass: selected
                    ? 'slds-tabs_default__item slds-is-active'
                    : 'slds-tabs_default__item'
            };
        });
    }
    get topicCountInGroup() {
        return this.filteredTopics.length;
    }
    get emptyTopicsMessage() {
        if (!this.hasTopicGroups) {
            return 'No topic groups yet. Use + to create a group, then add topics.';
        }
        return 'No topics in this group yet.';
    }
    _ensureSelectedTopicGroup() {
        const groups = this.topicGroups;
        if (!groups.length) {
            if (this.selectedTopicGroupId) this.selectedTopicGroupId = null;
            return;
        }
        if (!groups.some(g => g.Id === this.selectedTopicGroupId)) {
            this.selectedTopicGroupId = groups[0].Id;
        }
    }

    get allTopics() { return this._allRecords.filter(r => r.Dictionary_Sub_Type__c === 'Topic'); }
    get topicOptions() {
        return this.allTopics.map(t => ({ label: t.Name, value: t.Id }));
    }
    get topicCount() { return this.allTopics.length; }
    get hasTopics() { return this.filteredTopics.length > 0; }
    get filteredTopics() {
        const q = (this.topicSearch || '').toLowerCase();
        let topics = this.allTopics.filter(t =>
            !this.selectedTopicGroupId || t.Topic_Group_Dict__c === this.selectedTopicGroupId
        );
        if (q) {
            topics = topics.filter(t =>
                (t.Name || '').toLowerCase().includes(q) ||
                (t.Topic_Group_Dict__r?.Name || '').toLowerCase().includes(q) ||
                (t.Topic_Description__c || '').toLowerCase().includes(q));
        }
        return topics.map(topic => {
            const isSelected = this.selectedTopicIds.includes(topic.Id);
            return {
                ...topic,
                topicGroupName: topic.Topic_Group_Dict__r?.Name || '',
                isSelected,
                checkboxId: `topic-cb-${topic.Id}`,
                rowClass: isSelected ? 'topic-row_selected' : ''
            };
        });
    }
    get impactScoreLogicHelp() { return IMPACT_SCORE_LOGIC_HELP; }
    get topicSelectedCount() { return this.selectedTopicIds.length; }
    get hasTopicSelection() { return this.selectedTopicIds.length > 0; }
    get isAllVisibleTopicsSelected() {
        const ids = this.filteredTopics.map(t => t.Id);
        return ids.length > 0 && ids.every(id => this.selectedTopicIds.includes(id));
    }
    get isSomeVisibleTopicsSelected() {
        const ids = this.filteredTopics.map(t => t.Id);
        const n = ids.filter(id => this.selectedTopicIds.includes(id)).length;
        return n > 0 && n < ids.length;
    }
    get selectedTopics() {
        const ids = new Set(this.selectedTopicIds);
        return this.allTopics.filter(t => ids.has(t.Id));
    }
    get topicBulkModalTitle() {
        const n = this.selectedTopicIds.length;
        return `Edit ${n} topic${n !== 1 ? 's' : ''}`;
    }
    get bulkTopicGroupOptions() {
        const groups = this.topicGroups.map(g => ({ label: g.Name, value: g.Id }));
        return [
            { label: '— Keep current group —', value: BULK_KEEP_GROUP },
            { label: '— None —', value: '' },
            ...groups
        ];
    }
    get showBulkImpactMixedNote() {
        if (this._bulkTopicImpactTouched) return false;
        const values = new Set(this.selectedTopics.map(t => t.Impact_Campaign_Score_Logic__c === true));
        return values.size > 1;
    }
    get topicCountLabel() {
        const f = this.filteredTopics.length; const t = this.topicCount;
        if (f === t) return `${t} topic${t !== 1 ? 's' : ''}`;
        return `Showing ${f} of ${t} topics`;
    }
    get topicModalTitle() { return this.editTopic.Id ? 'Edit Topic' : 'Add Topic'; }

    get audienceTypes() {
        return this._personRecords.filter(r => r.Dictionary_Sub_Type__c === 'Audience Type');
    }
    get audienceOptions() {
        return [...this.audienceTypes]
            .sort((a, b) => String(a.Name || '').localeCompare(String(b.Name || '')))
            .map(a => ({ label: a.Name, value: a.Id }));
    }
    get hasNoAudienceTypes() { return this.audienceTypes.length === 0; }
    get pathEditorAudienceTypes() { return this.audienceTypes.map(a => ({ Id: a.Id, Name: a.Name })); }
    get chartPaths() {
        return this._localPaths.map(p => ({
            Id: p.Id, Name: p.Name, Is_Active__c: p.Is_Active__c, Path_Description__c: p.Path_Description__c,
            Distribution_Percent__c: p.Distribution_Percent__c, Audience_Type_Dict__c: p.Audience_Type_Dict__c
        }));
    }
    _audienceName(id) { return this.audienceTypes.find(a => a.Id === id)?.Name || ''; }

    get paths() {
        return [...this._localPaths]
            .sort((a, b) => {
                if (!!a.Is_Active__c !== !!b.Is_Active__c) return a.Is_Active__c ? -1 : 1;
                return String(a.Name || '').localeCompare(String(b.Name || ''));
            })
            .map(p => ({
                ...p,
                statusLabel: p.Is_Active__c ? 'Active' : 'Inactive',
                statusBadgeClass: p.Is_Active__c ? 'slds-badge cd-badge-active' : 'slds-badge slds-badge_lightest',
                rowClass: p.Is_Active__c ? '' : 'path-row_inactive',
                audienceName: this._audienceName(p.Audience_Type_Dict__c),
                hasAudience: !!this._audienceName(p.Audience_Type_Dict__c),
                allocationText: p.Is_Active__c ? `${Number(p.Distribution_Percent__c) || 0}%` : '—'
            }));
    }
    get hasPaths() { return this._localPaths.length > 0; }
    get noPaths() { return this._localPaths.length === 0; }

    /** Per audience type: the active paths share 100%. Paths without an audience type are listed separately. */
    get pathSums() {
        const sums = this.audienceTypes
            .filter(a => this._localPaths.some(p => p.Audience_Type_Dict__c === a.Id))
            .map(a => {
                const active = this._localPaths.filter(p => p.Audience_Type_Dict__c === a.Id && p.Is_Active__c);
                const sum = parseFloat(active.reduce((t, p) => t + (Number(p.Distribution_Percent__c) || 0), 0).toFixed(2));
                const off = !active.length || Math.abs(sum - 100) > 0.005;
                return {
                    key: a.Id,
                    name: a.Name,
                    sum,
                    off,
                    warning: !active.length ? 'no active path' : sum > 100 ? 'exceeds 100%' : 'does not reach 100%'
                };
            })
            .sort((a, b) => a.name.localeCompare(b.name));
        const unassigned = this._localPaths.filter(p => !this._audienceName(p.Audience_Type_Dict__c)).length;
        if (unassigned) {
            sums.push({ key: 'none', name: 'No audience type', sum: unassigned, off: true, warning: `${unassigned} path${unassigned === 1 ? '' : 's'} need an audience type`, isUnassigned: true });
        }
        return sums.map(item => ({ ...item, text: item.isUnassigned ? '' : `${item.sum}%` }));
    }
    get pathSumWarning() { return this.pathSums.some(item => item.off); }
    get pathModalTitle() { return this.editPath.Id ? 'Edit Activation Path' : 'Add Activation Path'; }

    get salesProcessTypes() { return this._allRecords.filter(r => r.Dictionary_Sub_Type__c === 'Sales Process Type'); }
    get hasSalesProcessTypes() { return this.salesProcessTypes.length > 0; }
    get salesProcessTypeCount() { return this.salesProcessTypes.length; }
    get salesProcessTypeModalTitle() { return this.editSalesProcessType.Id ? 'Edit Sales Process Type' : 'Add Sales Process Type'; }


    handleNewCampaignType() {
        this.editCampaignType = EMPTY_CAMPAIGN_TYPE();
        this.isCampaignTypeModalOpen = true;
    }
    closeCampaignTypeModal() {
        this.isCampaignTypeModalOpen = false;
    }
    handleEditCampaignType(e) {
        const rec = this._allRecords.find(r => r.Id === e.currentTarget.dataset.id);
        if (rec) {
            this.editCampaignType = { ...rec };
            this.isCampaignTypeModalOpen = true;
        }
    }
    handleCampaignTypeFieldChange(e) {
        this.editCampaignType = { ...this.editCampaignType, [e.target.dataset.field]: e.target.value };
    }
    handleCampaignTypeCheckboxChange(e) {
        const field = e.target.dataset.field;
        this.editCampaignType = { ...this.editCampaignType, [field]: e.target.checked };
    }
    async handleSaveCampaignType() {
        if (!this.editCampaignType.Name?.trim()) {
            this._showToast('Validation', 'Name is required.', 'warning');
            return;
        }
        const icon = String(this.editCampaignType.Campaign_Type_Icon__c || '').trim();
        if (icon && !SLDS_ICON_PATTERN.test(icon)) {
            this._showToast('Validation', 'Icon must look like utility:campaign.', 'warning');
            return;
        }
        const record = {
            ...this.editCampaignType,
            Name: this.editCampaignType.Name.trim(),
            Campaign_Type_Icon__c: icon
        };
        await this._saveCampaignRecord(record, () => { this.isCampaignTypeModalOpen = false; });
    }
    handleDeleteCampaignType(e) { this._openDeleteModal(e.currentTarget.dataset.id, e.currentTarget.dataset.name, 'campaignRecord'); }

    handleNewCampaignGroup() {
        this.editCampaignGroup = EMPTY_CAMPAIGN_GROUP();
        this.isCampaignGroupModalOpen = true;
    }
    closeCampaignGroupModal() { this.isCampaignGroupModalOpen = false; }
    handleEditCampaignGroup(e) {
        const rec = this._allRecords.find(r => r.Id === e.currentTarget.dataset.id);
        if (rec) {
            const { Campaign_Type_Dict__r, ...clean } = rec;
            this.editCampaignGroup = { ...clean };
            this.isCampaignGroupModalOpen = true;
        }
    }
    handleCampaignGroupFieldChange(e) {
        this.editCampaignGroup = { ...this.editCampaignGroup, [e.target.dataset.field]: e.detail?.value ?? e.target.value };
    }
    async handleSaveCampaignGroup() {
        if (!this.editCampaignGroup.Name?.trim()) {
            this._showToast('Validation', 'Name is required.', 'warning');
            return;
        }
        if (!this.editCampaignGroup.Campaign_Type_Dict__c) {
            this._showToast('Validation', 'Activation Type is required. A group belongs to one activation type.', 'warning');
            return;
        }
        if (!this.editCampaignGroup.Timing_Evaluation_Type__c) {
            this._showToast('Validation', 'Timing Evaluation Type is required.', 'warning');
            return;
        }
        const record = {
            ...this.editCampaignGroup,
            Name: this.editCampaignGroup.Name.trim(),
            Campaign_Type_Dict__c: this.editCampaignGroup.Campaign_Type_Dict__c,
            Timing_Evaluation_Type__c: this.editCampaignGroup.Timing_Evaluation_Type__c,
            Is_Active__c: this.editCampaignGroup.Is_Active__c !== false
        };
        await this._saveCampaignRecord(record, () => { this.isCampaignGroupModalOpen = false; });
    }
    handleDeleteCampaignGroup(e) {
        this._openDeleteModal(e.currentTarget.dataset.id, e.currentTarget.dataset.name, 'campaignRecord');
    }

    handleNewModelGroup() {
        this.editModelGroup = EMPTY_MODEL_GROUP();
        this.isModelGroupModalOpen = true;
    }
    closeModelGroupModal() { this.isModelGroupModalOpen = false; }
    handleEditModelGroup(e) {
        const rec = this._allRecords.find(r => r.Id === e.currentTarget.dataset.id);
        if (rec) { this.editModelGroup = { ...rec }; this.isModelGroupModalOpen = true; }
    }
    handleModelGroupFieldChange(e) {
        this.editModelGroup = { ...this.editModelGroup, [e.target.dataset.field]: e.target.value };
    }
    async handleSaveModelGroup() {
        if (!this.editModelGroup.Name?.trim()) {
            this._showToast('Validation', 'Group Name is required.', 'warning');
            return;
        }
        await this._saveCampaignRecord(this.editModelGroup, () => { this.isModelGroupModalOpen = false; });
    }
    handleDeleteModelGroup(e) {
        this._openDeleteModal(e.currentTarget.dataset.id, e.currentTarget.dataset.name, 'campaignRecord');
    }

    handleScoringSearch(e) {
        this.scoringSearch = e.target.value;
        // Drop selection of versions no longer visible after filter.
        const visible = new Set(this._filteredScoringVersions.map(r => r.Id));
        this.selectedScoringIds = this.selectedScoringIds.filter(id => visible.has(id));
    }

    handleScoringSort(e) {
        const field = e.currentTarget.dataset.field;
        if (!field) return;
        const header = this.scoringSortHeaders.find(h => h.field === field);
        if (!header?.sortable) return;
        if (this.scoringSortField === field) {
            this.scoringSortDir = this.scoringSortDir === 'asc' ? 'desc' : 'asc';
        } else {
            this.scoringSortField = field;
            this.scoringSortDir = 'asc';
        }
    }

    handleToggleScoringMaster(e) {
        // Ignore clicks that originated on checkbox / action controls.
        if (e.target.closest('.scoring-row-control')) return;
        const name = e.currentTarget.dataset.name;
        if (!name) return;
        this.expandedScoringMasters = {
            ...this.expandedScoringMasters,
            [name]: !this.expandedScoringMasters[name]
        };
    }

    handleScoringRowClick(e) {
        if (e.currentTarget.dataset.rowType !== 'master') return;
        this.handleToggleScoringMaster(e);
    }

    handleScoringMasterCheckbox(e) {
        e.stopPropagation();
        const name = e.currentTarget.dataset.name;
        const master = this.scoringMasterRows.find(m => m.key === name);
        if (!master) return;
        const childIds = master.versions.map(v => v.Id);
        if (e.target.checked) {
            this.selectedScoringIds = [...new Set([...this.selectedScoringIds, ...childIds])];
        } else {
            const drop = new Set(childIds);
            this.selectedScoringIds = this.selectedScoringIds.filter(id => !drop.has(id));
        }
    }

    handleScoringChildCheckbox(e) {
        e.stopPropagation();
        const id = e.currentTarget.dataset.id;
        if (!id) return;
        if (e.target.checked) {
            if (!this.selectedScoringIds.includes(id)) {
                this.selectedScoringIds = [...this.selectedScoringIds, id];
            }
        } else {
            this.selectedScoringIds = this.selectedScoringIds.filter(x => x !== id);
        }
    }

    handleScoringSelectAll(e) {
        const visible = this._visibleScoringVersionIds();
        if (e.target.checked) {
            this.selectedScoringIds = [...new Set([...this.selectedScoringIds, ...visible])];
        } else {
            const drop = new Set(visible);
            this.selectedScoringIds = this.selectedScoringIds.filter(id => !drop.has(id));
        }
    }

    handleClearScoringSelection() {
        this.selectedScoringIds = [];
    }

    handleStopPropagation(e) {
        e.stopPropagation();
    }

    handleBulkDeleteScorings() {
        const n = this.selectedScoringIds.length;
        if (!n) return;
        this._deleteIds = [...this.selectedScoringIds];
        this._deleteId = null;
        this._deleteType = 'scoringBulk';
        this.deleteTargetName = `${n} model definition${n !== 1 ? 's' : ''}`;
        this.isDeleteModalOpen = true;
    }

    renderedCallback() {
        // Sync indeterminate state on master / select-all checkboxes.
        this.template.querySelectorAll('input.scoring-master-cb').forEach(el => {
            const name = el.dataset.name;
            const master = this.scoringMasterRows.find(m => m.key === name);
            el.indeterminate = !!(master && master.isIndeterminate);
        });
        const topicSelectAll = this.template.querySelector('input.topic-select-all-cb');
        if (topicSelectAll) {
            topicSelectAll.indeterminate = this.isSomeVisibleTopicsSelected;
            topicSelectAll.checked = this.isAllVisibleTopicsSelected;
        }
        const selectAll = this.template.querySelector('input.scoring-select-all-cb');
        if (selectAll) {
            selectAll.indeterminate = this.isSomeVisibleScoringsSelected;
            selectAll.checked = this.isAllVisibleScoringsSelected;
        }
    }

    handleNewScoring() {
        this.scoringAsNewMaster = true;
        this.scoringNameLocked = false;
        this.editScoring = EMPTY_SCORING();
        this._loadOfferingOptions();
        this._loadData360DmoOptions();
        this.isScoringModalOpen = true;
    }

    handleNewScoringVersion(e) {
        const sourceId = e.currentTarget.dataset.id;
        const source = this.allScorings.find(r => r.Id === sourceId);
        if (!source) return;
        const maxVer = this.allScorings
            .filter(r => r.Name === source.Name)
            .reduce((m, r) => Math.max(m, Number(r.Version__c) || 0), 0);
        this.scoringAsNewMaster = false;
        this.scoringNameLocked = true;
        this.editScoring = {
            ...EMPTY_SCORING(),
            Name: source.Name,
            Version__c: maxVer + 1,
            Topic_Description__c: source.Topic_Description__c || '',
            Scoring_Model_Group_Dict__c: source.Scoring_Model_Group_Dict__c || null,
            Assigned_Topic_Dict__c: source.Assigned_Topic_Dict__c || null,
            Scoring_Model_Source_System__c: source.Scoring_Model_Source_System__c || '',
            Data360_DMO__c: source.Data360_DMO__c || '',
            Offering_Type__c: source.Offering_Type__c || 'Product Family',
            Product_Family__c: source.Product_Family__c || '',
            Family_of_Needs__c: source.Family_of_Needs__c || '',
            Model_Expiration_Date__c: null,
            Is_Active__c: false
        };
        this._loadOfferingOptions();
        this._loadData360DmoOptions();
        this.isScoringModalOpen = true;
    }

    closeScoringModal() { this.isScoringModalOpen = false; }

    handleEditScoring(e) {
        const rec = this.allScorings.find(t => t.Id === e.currentTarget.dataset.id);
        if (!rec) return;
        const {
            Scoring_Model_Group_Dict__r,
            Assigned_Topic_Dict__r,
            CreatedBy,
            LastModifiedBy,
            ...clean
        } = rec;
        this.scoringAsNewMaster = false;
        this.scoringNameLocked = true;
        this.editScoring = {
            ...clean,
            CreatedByName: CreatedBy?.Name || '',
            LastModifiedByName: LastModifiedBy?.Name || '',
            CreatedBy,
            LastModifiedBy
        };
        this._loadOfferingOptions();
        this._loadData360DmoOptions();
        this.isScoringModalOpen = true;
    }

    handleScoringFieldChange(e) {
        const field = e.target.dataset.field;
        let value = e.detail?.value ?? e.target.value;
        if (field === 'Is_Active__c') {
            value = e.target.checked;
        }
        this.editScoring = { ...this.editScoring, [field]: value };
    }

    handleScoringActiveToggle(e) {
        const wantActive = e.target.checked === true;
        if (wantActive) {
            const missing = this._scoringActivationMissingFields();
            if (missing.length) {
                // Revert toggle — keep draft until required fields are complete.
                this.editScoring = { ...this.editScoring, Is_Active__c: false };
                this._showToast(
                    'Cannot activate',
                    `Complete required fields first: ${missing.join(', ')}`,
                    'warning'
                );
                return;
            }
        }
        this.editScoring = { ...this.editScoring, Is_Active__c: wantActive };
    }

    handleScoringOfferingTypeChange(e) {
        const value = e.target.value;
        this.pfFilterCustomerTypes = [];
        this.pfFilterRecordTypes = [];
        this.fonFilterCustomerTypes = [];
        this.editScoring = {
            ...this.editScoring,
            Offering_Type__c: value,
            Product_Family__c: value === 'Product Family' ? this.editScoring.Product_Family__c : '',
            Family_of_Needs__c: value === 'Family of Needs' ? this.editScoring.Family_of_Needs__c : ''
        };
        this._syncOfferingChecksFromEdit();
    }

    handleCustomerTypeFilter(e) {
        const val = e.currentTarget.dataset.value;
        if (this.pfFilterCustomerTypes.includes(val)) {
            this.pfFilterCustomerTypes = this.pfFilterCustomerTypes.filter(v => v !== val);
        } else {
            this.pfFilterCustomerTypes = [...this.pfFilterCustomerTypes, val];
        }
    }

    handleRecordTypeFilterBadge(e) {
        const val = e.currentTarget.dataset.value;
        if (this.pfFilterRecordTypes.includes(val)) {
            this.pfFilterRecordTypes = this.pfFilterRecordTypes.filter(v => v !== val);
        } else {
            this.pfFilterRecordTypes = [...this.pfFilterRecordTypes, val];
        }
    }

    handleFonCustomerTypeFilter(e) {
        const val = e.currentTarget.dataset.value;
        if (this.fonFilterCustomerTypes.includes(val)) {
            this.fonFilterCustomerTypes = this.fonFilterCustomerTypes.filter(v => v !== val);
        } else {
            this.fonFilterCustomerTypes = [...this.fonFilterCustomerTypes, val];
        }
    }

    handleSelectAllProductFamilies(e) {
        const checked = e.target.checked;
        this.selectAllProductFamilies = checked;
        this.productFamilyOptions = this.productFamilyOptions.map(o => ({ ...o, checked }));
        this._persistProductFamilySelection();
    }

    handleSelectAllFamilyOfNeeds(e) {
        const checked = e.target.checked;
        this.selectAllFamilyOfNeeds = checked;
        this.familyOfNeedsOptions = this.familyOfNeedsOptions.map(o => ({ ...o, checked }));
        this._persistFonSelection();
    }

    handleScoringProductFamilyToggle(e) {
        const value = e.target.dataset.value;
        const checked = e.target.checked;
        this.productFamilyOptions = this.productFamilyOptions.map(o =>
            o.value === value ? { ...o, checked } : o
        );
        this._persistProductFamilySelection();
    }

    handleScoringFonToggle(e) {
        const value = e.target.dataset.value;
        const checked = e.target.checked;
        this.familyOfNeedsOptions = this.familyOfNeedsOptions.map(o =>
            o.value === value ? { ...o, checked } : o
        );
        this._persistFonSelection();
    }

    handleRequestExpire() {
        this.isExpireConfirmOpen = true;
    }

    handleCancelExpire() {
        this.isExpireConfirmOpen = false;
    }

    async handleConfirmExpire() {
        this.isExpireConfirmOpen = false;
        this.editScoring = { ...this.editScoring, Is_Active__c: false };
        if (this.editScoring.Id) await this.handleSaveScoring();
    }

    async handleSaveScoring() {
        const name = (this.editScoring.Name || '').trim();
        const missing = this._scoringActivationMissingFields();
        if (missing.length) {
            this._showToast('Validation', `Complete required fields: ${missing.join(', ')}`, 'warning');
            return;
        }
        const isActive = this.editScoring.Is_Active__c === true;

        const {
            Scoring_Model_Group_Dict__r,
            Assigned_Topic_Dict__r,
            CreatedBy,
            CreatedByName,
            LastModifiedBy,
            LastModifiedByName,
            CreatedDate,
            LastModifiedDate,
            groupName,
            topicName,
            offeringLabel,
            offeringValuesShort,
            createdDisplay,
            modifiedDisplay,
            createdByName,
            expirationDisplay,
            activeLabel,
            statusLabel,
            statusBadgeClass,
            ...record
        } = this.editScoring;

        this.isSaving = true;
        try {
            await saveScoringModel({
                record: {
                    ...record,
                    Name: name,
                    Dictionary_Sub_Type__c: 'Scoring Model',
                    Scoring_Model_Group_Dict__c: record.Scoring_Model_Group_Dict__c || null,
                    Assigned_Topic_Dict__c: record.Assigned_Topic_Dict__c || null,
                    Is_Active__c: isActive
                },
                asNewMaster: this.scoringAsNewMaster && !record.Id
            });
            this._showToast('Success', 'Model definition saved.', 'success');
            this.isScoringModalOpen = false;
            await refreshApex(this._wiredCampaignResult);
        } catch (err) {
            this._showToast('Error', err.body?.message || 'Save failed.', 'error');
        } finally {
            this.isSaving = false;
        }
    }

    handleNewTier() { this.editTier = EMPTY_TIER(); this.isTierModalOpen = true; }
    closeTierModal() { this.isTierModalOpen = false; }
    handleEditTier(e) {
        const rec = this._allTiers.find(t => t.Id === e.currentTarget.dataset.id);
        if (rec) { this.editTier = { ...rec }; this.isTierModalOpen = true; }
    }
    handleTierFieldChange(e) {
        const v = e.target.dataset.field === 'Tier_Number__c' ? Number(e.target.value) : e.target.value;
        this.editTier = { ...this.editTier, [e.target.dataset.field]: v };
    }
    handleTierAttrChange(e) {
        this.editTier = { ...this.editTier, [e.target.dataset.field]: e.detail.value };
    }
    handleTierExclusionChange(e) {
        this.editTier = { ...this.editTier, [e.target.dataset.field]: e.target.checked };
    }

    handleSelectAllExclusions(e) {
        const checked = e.target.checked;
        const updates = {};
        TIER_EXCL_FIELDS.forEach(ef => { updates[ef.field] = checked; });
        this.editTier = { ...this.editTier, ...updates };
    }
    handleTierCampaignTypeToggle(e) {
        const name = e.target.dataset.name;
        const checked = e.target.checked;
        const current = (this.editTier.Supported_Campaign_Types__c || '').split(',').map(s => s.trim()).filter(Boolean);
        const updated = checked ? [...current.filter(n => n !== name), name] : current.filter(n => n !== name);
        this.editTier = { ...this.editTier, Supported_Campaign_Types__c: updated.join(', ') };
    }
    async handleSaveTier() {
        if (!this.editTier.Tier_Number__c) { this._showToast('Validation', 'Tier Number is required.', 'warning'); return; }
        this.isSaving = true;
        try {
            await saveCampaignTier({ record: this.editTier });
            this._showToast('Success', 'Tier saved.', 'success');
            this.isTierModalOpen = false;
            await refreshApex(this._wiredTiersResult);
        } catch (e) { this._showToast('Error', e.body?.message || 'Save failed.', 'error'); }
        finally { this.isSaving = false; }
    }
    handleDeleteTier(e) { this._openDeleteModal(e.currentTarget.dataset.id, `Tier ${e.currentTarget.dataset.num}`, 'tier'); }

    handleTopicGroupTabClick(e) {
        e.preventDefault();
        const id = e.currentTarget.dataset.id;
        if (id) this.selectedTopicGroupId = id;
    }
    handleNewTopicGroup(e) {
        if (e) e.preventDefault();
        this.editTopicGroup = EMPTY_TOPIC_GROUP();
        this.isTopicGroupModalOpen = true;
    }
    closeTopicGroupModal() { this.isTopicGroupModalOpen = false; }
    handleEditTopicGroup(e) {
        const id = e?.currentTarget?.dataset?.id || this.selectedTopicGroupId;
        const rec = this._allRecords.find(r => r.Id === id);
        if (rec) { this.editTopicGroup = { ...rec }; this.isTopicGroupModalOpen = true; }
    }
    handleTopicGroupFieldChange(e) {
        this.editTopicGroup = { ...this.editTopicGroup, [e.target.dataset.field]: e.target.value };
    }
    async handleSaveTopicGroup() {
        if (!this.editTopicGroup.Name?.trim()) { this._showToast('Validation', 'Name is required.', 'warning'); return; }
        const wasNew = !this.editTopicGroup.Id;
        const name = this.editTopicGroup.Name.trim();
        await this._saveCampaignRecord(this.editTopicGroup, () => { this.isTopicGroupModalOpen = false; });
        if (wasNew) {
            const created = this.topicGroups.find(g => g.Name === name);
            if (created) this.selectedTopicGroupId = created.Id;
        }
    }
    handleDeleteTopicGroup(e) {
        const id = e?.currentTarget?.dataset?.id || this.selectedTopicGroupId;
        const name = e?.currentTarget?.dataset?.name || this.selectedTopicGroup?.Name;
        if (!id) return;
        this._openDeleteModal(id, name, 'campaignRecord');
    }

    handleTopicSearch(e) { this.topicSearch = e.target.value; }
    handleNewTopic() {
        this.editTopic = {
            ...EMPTY_TOPIC(),
            Topic_Group_Dict__c: this.selectedTopicGroupId || null
        };
        this.isTopicModalOpen = true;
    }
    closeTopicModal() { this.isTopicModalOpen = false; }
    handleEditTopic(e) {
        const rec = this._allRecords.find(r => r.Id === e.currentTarget.dataset.id);
        if (rec) {
            const { Topic_Group_Dict__r, ...clean } = rec;
            this.editTopic = { ...clean };
            this.isTopicModalOpen = true;
        }
    }
    handleTopicFieldChange(e) {
        this.editTopic = { ...this.editTopic, [e.target.dataset.field]: e.detail?.value ?? e.target.value };
    }
    handleTopicImpactChange(e) {
        this.editTopic = { ...this.editTopic, Impact_Campaign_Score_Logic__c: e.target.checked === true };
    }

    handleTopicRowCheckbox(e) {
        const id = e.target.dataset.id;
        if (e.target.checked) {
            if (!this.selectedTopicIds.includes(id)) {
                this.selectedTopicIds = [...this.selectedTopicIds, id];
            }
        } else {
            this.selectedTopicIds = this.selectedTopicIds.filter(x => x !== id);
        }
    }
    handleTopicSelectAll(e) {
        const visible = this.filteredTopics.map(t => t.Id);
        if (e.target.checked) {
            this.selectedTopicIds = [...new Set([...this.selectedTopicIds, ...visible])];
        } else {
            const drop = new Set(visible);
            this.selectedTopicIds = this.selectedTopicIds.filter(id => !drop.has(id));
        }
    }
    handleClearTopicSelection() { this.selectedTopicIds = []; }

    handleBulkEditTopics() {
        const topics = this.selectedTopics;
        if (!topics.length) return;
        const groups = new Set(topics.map(t => t.Topic_Group_Dict__c || ''));
        this.bulkTopicGroup = groups.size === 1 ? [...groups][0] : BULK_KEEP_GROUP;
        this.bulkTopicImpact = topics.every(t => t.Impact_Campaign_Score_Logic__c === true);
        this._bulkTopicImpactTouched = false;
        this.isTopicBulkModalOpen = true;
    }
    closeTopicBulkModal() { this.isTopicBulkModalOpen = false; }
    handleBulkTopicGroupChange(e) { this.bulkTopicGroup = e.detail.value; }
    handleBulkTopicImpactChange(e) {
        this.bulkTopicImpact = e.target.checked === true;
        this._bulkTopicImpactTouched = true;
    }
    async handleSaveBulkTopics() {
        const changeGroup = this.bulkTopicGroup !== BULK_KEEP_GROUP;
        const changeImpact = this._bulkTopicImpactTouched;
        if (!changeGroup && !changeImpact) {
            this.isTopicBulkModalOpen = false;
            return;
        }
        const records = this.selectedTopics.map(t => {
            const rec = { Id: t.Id, Dictionary_Sub_Type__c: 'Topic' };
            if (changeGroup) rec.Topic_Group_Dict__c = this.bulkTopicGroup || null;
            if (changeImpact) rec.Impact_Campaign_Score_Logic__c = this.bulkTopicImpact;
            return rec;
        });
        this.isSaving = true;
        try {
            await saveCampaignRecordsBulk({ records });
            this._showToast('Success', `${records.length} topic${records.length !== 1 ? 's' : ''} updated.`, 'success');
            this.isTopicBulkModalOpen = false;
            await refreshApex(this._wiredCampaignResult);
        } catch (e) {
            this._showToast('Error', e.body?.message || 'Save failed.', 'error');
        } finally {
            this.isSaving = false;
        }
    }

    handleBulkDeleteTopics() {
        const n = this.selectedTopicIds.length;
        if (!n) return;
        this._deleteIds = [...this.selectedTopicIds];
        this._deleteId = null;
        this._deleteType = 'topicBulk';
        this.deleteTargetName = `${n} topic${n !== 1 ? 's' : ''}`;
        this.isDeleteModalOpen = true;
    }
    async handleSaveTopic() {
        if (!this.editTopic.Name?.trim()) { this._showToast('Validation', 'Topic Name is required.', 'warning'); return; }
        const record = {
            ...this.editTopic,
            Topic_Group_Dict__c: this.editTopic.Topic_Group_Dict__c || null,
            Impact_Campaign_Score_Logic__c: this.editTopic.Impact_Campaign_Score_Logic__c === true
        };
        await this._saveCampaignRecord(record, () => { this.isTopicModalOpen = false; });
    }

    handleNewPath() { this.editPath = EMPTY_PATH(); this.isPathModalOpen = true; }
    closePathModal() { this.isPathModalOpen = false; }
    handlePathFieldChange(e) {
        this.editPath = { ...this.editPath, [e.target.dataset.field]: e.target.value };
    }
    handlePathCheckboxChange(e) {
        this.editPath = { ...this.editPath, [e.target.dataset.field]: e.target.checked };
    }
    handlePathAudienceChange(e) {
        this.editPath = { ...this.editPath, Audience_Type_Dict__c: e.detail.value || null };
    }
    async handleSavePath() {
        if (!this.editPath.Name?.trim()) { this._showToast('Validation', 'Name is required.', 'warning'); return; }
        if (!this.editPath.Audience_Type_Dict__c) { this._showToast('Validation', 'Select the audience type this path applies to.', 'warning'); return; }
        await this._saveCampaignRecord(this.editPath, () => { this.isPathModalOpen = false; });
    }

    // ─── Activation path editor ───────────────────────────────────────────────

    @track isPathEditorOpen = false;
    pathEditorPaths = [];
    pathEditorError = '';

    handleOpenPathEditor() {
        this.pathEditorPaths = this._localPaths.map(p => ({
            Id: p.Id,
            Name: p.Name,
            Is_Active__c: p.Is_Active__c,
            Distribution_Percent__c: p.Distribution_Percent__c,
            Audience_Type_Dict__c: p.Audience_Type_Dict__c,
            Path_Description__c: p.Path_Description__c
        }));
        this.pathEditorError = '';
        this.isPathEditorOpen = true;
    }

    handleClosePathEditor() {
        this.isPathEditorOpen = false;
    }

    async handleSavePaths(event) {
        const records = event.detail?.records || [];
        if (!records.length) {
            this.isPathEditorOpen = false;
            return;
        }
        this.isSaving = true;
        this.pathEditorError = '';
        try {
            await saveActivationPaths({ records });
            this._showToast('Success', 'Activation paths saved.', 'success');
            this.isPathEditorOpen = false;
            await refreshApex(this._wiredCampaignResult);
        } catch (e) {
            this.pathEditorError = e.body?.message || e.message || 'Save failed.';
        } finally {
            this.isSaving = false;
        }
    }

    handleNewSalesProcessType() { this.editSalesProcessType = EMPTY_SALES_PROCESS(); this.isSalesProcessTypeModalOpen = true; }
    closeSalesProcessTypeModal() { this.isSalesProcessTypeModalOpen = false; }
    handleEditSalesProcessType(e) {
        const rec = this._allRecords.find(r => r.Id === e.currentTarget.dataset.id);
        if (rec) { this.editSalesProcessType = { ...rec }; this.isSalesProcessTypeModalOpen = true; }
    }
    handleSalesProcessTypeFieldChange(e) {
        this.editSalesProcessType = { ...this.editSalesProcessType, [e.target.dataset.field]: e.target.value };
    }
    async handleSaveSalesProcessType() {
        if (!this.editSalesProcessType.Name?.trim()) { this._showToast('Validation', 'Name is required.', 'warning'); return; }
        await this._saveCampaignRecord(this.editSalesProcessType, () => { this.isSalesProcessTypeModalOpen = false; });
    }


    handleDeleteCampaignRecord(e) { this._openDeleteModal(e.currentTarget.dataset.id, e.currentTarget.dataset.name, 'campaignRecord'); }
    closeDeleteModal() {
        this.isDeleteModalOpen = false;
        this._deleteIds = null;
    }

    _openDeleteModal(id, name, type) {
        this._deleteId = id;
        this._deleteIds = null;
        this._deleteType = type;
        this.deleteTargetName = name;
        this.isDeleteModalOpen = true;
    }

    async handleConfirmDelete() {
        this.isDeleteModalOpen = false;
        this.isSaving = true;
        const deleteId = this._deleteId;
        const deleteType = this._deleteType;
        const showBlocked = (report) => { this.dependencyReport = report; };
        try {
            if (deleteType === 'tier') {
                const deleted = await runCampaignTierDeleteWithDependencyCheck({
                    recordId: deleteId,
                    deleteFn: () => deleteCampaignTier({ recordId: deleteId }),
                    onBlocked: showBlocked
                });
                if (!deleted) return;
                await refreshApex(this._wiredTiersResult);
                this._showToast('Success', 'Deleted.', 'success');
            } else if ((deleteType === 'scoringBulk' || deleteType === 'topicBulk') && this._deleteIds?.length) {
                const ids = [...this._deleteIds];
                this._deleteIds = null;
                const { deletedIds, blockedReports, failures } = await runBulkDictionaryDeleteWithDependencyCheck({
                    recordIds: ids,
                    deleteFn: (recordId) => deleteDictionaryRecord({ recordId })
                });
                const removed = new Set(deletedIds);
                this.selectedScoringIds = this.selectedScoringIds.filter(id => !removed.has(id));
                this.selectedTopicIds = this.selectedTopicIds.filter(id => !removed.has(id));
                if (deletedIds.length) {
                    await refreshApex(this._wiredCampaignResult);
                    this._showToast('Success', `${deletedIds.length} deleted.`, 'success');
                }
                if (failures.length) {
                    this._showToast('Error', failures.map(f => f.message).join(' '), 'error');
                }
                const combined = combineBlockedReports(blockedReports);
                if (combined) {
                    this.dependencyReport = combined;
                }
            } else {
                const deleted = await runDictionaryDeleteWithDependencyCheck({
                    recordId: deleteId,
                    deleteFn: () => deleteDictionaryRecord({ recordId: deleteId }),
                    onBlocked: showBlocked
                });
                if (!deleted) return;
                this.selectedScoringIds = this.selectedScoringIds.filter(id => id !== deleteId);
                this.selectedTopicIds = this.selectedTopicIds.filter(id => id !== deleteId);
                await refreshApex(this._wiredCampaignResult);
                this._showToast('Success', 'Deleted.', 'success');
            }
        } catch (e) {
            const message = e.body?.message || e.message || 'Delete failed.';
            if (isDependencyBlockedMessage(message) && deleteId) {
                const report = deleteType === 'tier'
                    ? await fetchCampaignTierDeleteReport(deleteId)
                    : await fetchDictionaryDeleteReport(deleteId);
                if (reportHasDependencies(report)) {
                    this.dependencyReport = report;
                    return;
                }
            }
            this._showToast('Error', message, 'error');
        }
        finally { this.isSaving = false; }
    }

    handleCloseDependencyDialog() {
        this.dependencyReport = null;
    }

    get isDependencyDialogOpen() {
        return reportHasDependencies(this.dependencyReport);
    }

    async _saveCampaignRecord(record, onSuccess) {
        this.isSaving = true;
        try {
            await saveCampaignRecord({ record });
            this._showToast('Success', 'Saved.', 'success');
            if (onSuccess) onSuccess();
            await refreshApex(this._wiredCampaignResult);
        } catch (e) { this._showToast('Error', e.body?.message || 'Save failed.', 'error'); }
        finally { this.isSaving = false; }
    }

    _showToast(title, message, variant) {
        this.dispatchEvent(new ShowToastEvent({ title, message, variant }));
    }
}