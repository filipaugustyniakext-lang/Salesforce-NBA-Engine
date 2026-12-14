import { LightningElement, api, track, wire } from 'lwc';
import { NavigationMixin } from 'lightning/navigation';
import { ShowToastEvent } from 'lightning/platformShowToastEvent';
import getActiveProducts from '@salesforce/apex/OfferController.getActiveProducts';
import getProductFamilyValues from '@salesforce/apex/OfferController.getProductFamilyValues';
import getCustomerTypeOptions from '@salesforce/apex/OfferController.getCustomerTypeOptions';
import saveNewOffer from '@salesforce/apex/OfferController.saveNewOffer';
import createNewVersion from '@salesforce/apex/OfferController.createNewVersion';
import updateVersion from '@salesforce/apex/OfferController.updateVersion';
import updateVersionCtaFields from '@salesforce/apex/OfferController.updateVersionCtaFields';
import updateVersionDatesAndUrls from '@salesforce/apex/OfferController.updateVersionDatesAndUrls';
import updateMasterOffer from '@salesforce/apex/OfferController.updateMasterOffer';
import getOfferById from '@salesforce/apex/OfferController.getOfferById';
import getVersionById from '@salesforce/apex/OfferController.getVersionById';
import getOfferVersions from '@salesforce/apex/OfferController.getOfferVersions';
import activateOffer from '@salesforce/apex/OfferController.activateOfferVersion';
import activateVersion from '@salesforce/apex/OfferController.activateVersion';
import deactivateOffer from '@salesforce/apex/OfferController.deactivateOffer';
import decommissionOffer from '@salesforce/apex/OfferController.decommissionOffer';
import checkVersionDates from '@salesforce/apex/OfferController.checkVersionDates';
import checkActiveValidToOverlap from '@salesforce/apex/OfferController.checkActiveValidToOverlap';
import resolveDateOverlap from '@salesforce/apex/OfferController.resolveDateOverlap';
import getOfferAttributesForFamily from '@salesforce/apex/OfferAttributeController.getOfferAttributesForFamily';
import scoreOffer from '@salesforce/apex/OfferAttractivenessCalculator.scoreOffer';
import scoreIssues from '@salesforce/apex/OfferAttractivenessCalculator.scoreIssues';
import getActiveLocales from '@salesforce/apex/MarketingDictionaryController.getActiveLocales';
import getBannerIntentOptions from '@salesforce/apex/MarketingDictionaryController.getBannerIntentOptions';
import getProductFamilyCustomerTypes from '@salesforce/apex/MarketingDictionaryController.getProductFamilyCustomerTypes';
import getProductFamilyByRecordType from '@salesforce/apex/MarketingDictionaryController.getProductFamilyByRecordType';
import getSalesforceLocales from '@salesforce/apex/SalesforceLocaleController.getSalesforceLocales';
import {
    buildLocaleLabelMap,
    localeDisplay
} from 'c/salesforceLocaleUtils';

const ATTR_WEIGHT_HELP =
    'This percentage is the weight of this attribute’s value in the total attractiveness score — how strongly the chosen value affects the final attractiveness calculation.';

const OFFER_COUNTRY_CODES = new Set(['PL', 'ES', 'PT']);

// Offer_Version__c parameter fields copied into offerParams when prefilling an
// existing version (edit / clone / new-version). This is NOT a rendering catalog:
// Offer Attributes step fields, labels, required-ness, types and picklist options
// all come from the Marketing Dictionary (mdAttributes). This list only tells
// prefill which version fields carry offer-parameter values worth restoring.
const VERSION_PARAM_FIELDS = [
    'Minimal_Amount__c', 'Maximum_Amount__c', 'Maximum_Tenure__c', 'RRSO__c',
    'Commission_Amount_Flat_Fee__c', 'Representative_Example__c', 'Duration_Days__c',
    'Nominal_Interest_Rate__c', 'Interest_Capitalization__c', 'Max_Owned_Products_Limit__c',
    'Deposit_Duration_Months__c', 'Base_Interest_Rate__c', 'Promotional_Interest_Rate__c',
    'Grace_Period_Days__c', 'Commission_Percentage__c', 'Card_Fee__c',
    'Maximum_Promotional_Amount__c', 'Earlier_Repayment_Fee__c', 'Interest_Type__c',
    'Sales_Process__c', 'NO_Fees_Conditions_Simplicity__c', 'Additional_VAS__c',
    'Own_Input_Percentage__c', 'Product_Id__c'
];

export default class OfferManager extends NavigationMixin(LightningElement) {
    /** Set to true when embedded inside another component (e.g. offerVersionPanel).
     *  Suppresses all NavigationMixin calls — parent handles routing via events. */
    @api hosted = false;

    /**
     * 'new-version' — blank wizard pre-seeded with offer name (read-only) + next version number.
     *                  Source version supplies product family / params as defaults; dates cleared.
     * 'clone'       — wizard pre-filled from sourceVersionId; all fields editable; dates cleared & validated.
     * 'edit'        — wizard pre-filled from sourceVersionId; all fields editable (same as clone but intent is update).
     * null / unset  — create brand-new offer from scratch.
     */
    @api wizardMode = null;

    _sourceVersionId = '';
    @api
    get sourceVersionId() { return this._sourceVersionId; }
    set sourceVersionId(value) {
        this._sourceVersionId = value;
        if (value) {
            Promise.resolve().then(() => this.loadSourceVersion());
        }
    }

    _recordId = '';
    @api
    get recordId() { return this._recordId; }
    set recordId(value) {
        this._recordId = value;
        if (value && !this._sourceVersionId) {
            Promise.resolve().then(() => this.loadExistingOffer());
        }
    }

    _versionId = '';
    @api
    get versionId() { return this._versionId; }
    set versionId(value) {
        this._versionId = value;
        if (value) {
            Promise.resolve().then(() => this.loadExistingVersion());
        }
    }

    @track currentStep = 1;
    @track isLoading = false;
    @track offerParams = {};

    @track offerName = '';
    @track existingOfferName = '';
    @track countryCode = '';
    @track selectedLocaleId = '';
    @track selectedLocaleName = '';
    @track _activeLocales = [];
    _localeLabels = new Map();
    @track ctaIntentOptions = [];
    @track ctaIntentSearch = '';
    @track ctaIntentDropdownOpen = false;
    @track offerStatus = 'Draft';
    @track isActive = false;
    @track isPromo = false;
    @track currentVersionId = '';
    @track currentVersionSfId = '';
    @track currentVersionStatus = 'Draft';
    @track currentScheduleStatus = null;
    @track statusLocked = true;
    @track showDecommissionConfirm = false;

    @track validFrom = '';
    @track validTo = '';

    @track ctaUrl = '';
    @track ctaDurl = '';
    @track ctaIntent = '';
    @track regUrl = '';

    @track showOverlapConfirm = false;
    @track overlapCurrentValidFrom = '';
    @track overlapCurrentValidTo = '';
    @track overlapMode = '';
    @track overlapStartsLater = false;
    @track overlapScheduledName = '';

    // selectedCustomerTypes holds Marketing_Dictionary__c Ids (Id-based junction selection).
    @track selectedCustomerTypes = [];
    // Customer Type dictionary entries [{id, name}] for Id↔Name resolution on save/load.
    // Offering pills are derived like Campaign Wizard from productFamilyCustomerTypes
    // (only CTs actually linked to active products), not the full dictionary list.
    @track customerTypeDictOptions = [];
    ctNameById = {};
    @track productFamilyCustomerTypes = {};
    @track productFamilyByRecordType = {};
    @track selectedProductFamily = '';
    @track selectedProductIds = [];

    @track allProducts = [];
    @track allProductFamilies = [];

    @track showDeactivateConfirm = false;
    @track pendingStatusValue = '';

    @track showValidationErrors = false;
    // true after a check for activation (everything required); false for a Draft save.
    @track fullValidation = false;
    @track showOptionalParams = false;
    @track mdAttributes = [];
    // MERGE 2026-09-14: loading flag for Step 2 attribute fetch (from Filip's version).
    // To revert: remove this line and the isLoadingAttributes usages in loadMdAttributes/hasVisibleParams.
    @track isLoadingAttributes = false;
    @track _pendingSourceProducts = '';

    totalSteps = 4;

    connectedCallback() {
        this.loadLocales();
        this.loadIntentOptions();
    }

    @wire(getSalesforceLocales)
    wiredSalesforceLocales({ data }) {
        if (data) {
            this._localeLabels = buildLocaleLabelMap(data);
        }
    }

    loadLocales() {
        getActiveLocales()
            .then(rows => {
                this._activeLocales = rows || [];
                this._syncLocaleFromCountry();
            })
            .catch(err => {
                console.error('Error loading locales:', err);
                this._activeLocales = [];
            });
    }

    loadIntentOptions() {
        getBannerIntentOptions()
            .then(rows => {
                const options = (rows || []).map(r => ({
                    label: r.label || r.value,
                    value: r.value || r.label
                }));
                // Preserve a free-text legacy value that is not in the App Intents list.
                if (this.ctaIntent && !options.some(o => o.value === this.ctaIntent)) {
                    options.unshift({ label: `${this.ctaIntent} (custom)`, value: this.ctaIntent });
                }
                this.ctaIntentOptions = options;
                if (this.ctaIntent && !this.ctaIntentSearch) {
                    this.ctaIntentSearch = this.ctaIntent;
                }
            })
            .catch(err => {
                console.error('Error loading CTA intents:', err);
                this.ctaIntentOptions = [];
            });
    }

    get ctaIntentComboboxClass() {
        return this.ctaIntentDropdownOpen
            ? 'slds-combobox slds-dropdown-trigger slds-dropdown-trigger_click slds-is-open'
            : 'slds-combobox slds-dropdown-trigger slds-dropdown-trigger_click';
    }

    get filteredCtaIntentOptions() {
        const q = (this.ctaIntentSearch || '').trim().toLowerCase();
        const selected = this.ctaIntent;
        return (this.ctaIntentOptions || [])
            .filter(o => !q || (o.label || o.value || '').toLowerCase().includes(q))
            .map(o => ({
                label: o.label || o.value,
                value: o.value,
                isSelected: o.value === selected,
                optionClass: o.value === selected
                    ? 'slds-media slds-listbox__option slds-listbox__option_plain slds-media_small slds-is-selected'
                    : 'slds-media slds-listbox__option slds-listbox__option_plain slds-media_small'
            }));
    }

    get ctaIntentNoMatches() {
        return this.ctaIntentDropdownOpen && this.filteredCtaIntentOptions.length === 0;
    }

    _countryFromLocaleName(name) {
        const match = String(name || '').trim().match(/_([A-Za-z0-9]+)$/);
        return match ? match[1].toUpperCase() : '';
    }

    _syncLocaleFromCountry() {
        if (this.selectedLocaleId) {
            const match = this._activeLocales.find(l => l.Id === this.selectedLocaleId);
            if (match) {
                this.selectedLocaleName = match.Name;
                const derived = this._countryFromLocaleName(match.Name);
                if (derived && OFFER_COUNTRY_CODES.has(derived)) {
                    this.countryCode = derived;
                }
                return;
            }
        }
        const cc = (this.countryCode || '').replace(/,+$/, '');
        if (!cc) {
            const preferred = this._activeLocales.find(l => l.Is_Default__c === true)
                || this._activeLocales[0];
            if (preferred) {
                this.selectedLocaleId = preferred.Id;
                this.selectedLocaleName = preferred.Name;
                const derived = this._countryFromLocaleName(preferred.Name);
                if (derived && OFFER_COUNTRY_CODES.has(derived)) {
                    this.countryCode = derived;
                }
            }
            return;
        }
        const match = this._activeLocales.find(l => this._countryFromLocaleName(l.Name) === cc);
        if (match) {
            this.selectedLocaleId = match.Id;
            this.selectedLocaleName = match.Name;
        }
    }

    async loadExistingOffer() {
        if (this._sourceVersionId) return; // loadSourceVersion handles this path
        this.isLoading = true;
        try {
            const offer = await getOfferById({ offerId: this.recordId });
            if (offer) {
                this.existingOfferName = offer.Name || '';
                this.offerName = offer.Name || '';
                this.countryCode = offer.Country_Code__c || this.parseCountryCodeFromName(offer.Name) || '';
                this._syncLocaleFromCountry();
                this.offerStatus = offer.Offer_Status__c || 'Draft';
                this.isActive = offer.Is_Active__c || false;
                this.isPromo = offer.Is_Promo__c || false;
                this.currentVersionId = offer.Offer_Version_Id__c || '';
                this.selectedProductFamily = offer.Product_Family_Name__c || '';
                this.validFrom = offer.Valid_From__c || '';
                this.validTo = offer.Valid_To__c || '';
                this._pendingSourceProducts = offer.Source_Products__c || '';
                this.resolveSourceProductIds();
                this.hydrateAdditionalParams(offer.Additional_Parameters__c);
            }

            const versions = await getOfferVersions({ offerId: this.recordId });
            if (versions && versions.length > 0) {
                const latest = versions[0];
                this.currentVersionSfId = latest.Id || '';
                this.currentVersionStatus = latest.Version_Status__c || 'Draft';
                this.currentScheduleStatus = latest.Schedule_Status__c || null;
                this.prefillFromVersion(latest);
            }
            this.applyEditableName();
            this.loadMdAttributes();
        } catch (error) {
            console.error('Error loading offer:', error);
        } finally {
            this.isLoading = false;
        }
    }

    async loadExistingVersion() {
        this.isLoading = true;
        try {
            const version = await getVersionById({ versionId: this._versionId });
            if (version) {
                // The parent Offer__c is accessed via the lookup
                this._recordId = version.Offer_Lookup__c || '';
                this.currentVersionSfId = version.Id || '';
                this.currentVersionId = version.Offer_Version_Id__c || '';
                this.currentVersionStatus = version.Version_Status__c || 'Draft';
                this.currentScheduleStatus = version.Schedule_Status__c || null;

                // Load parent offer for status/name
                if (this._recordId) {
                    const offer = await getOfferById({ offerId: this._recordId });
                    if (offer) {
                        this.existingOfferName = offer.Name || '';
                        this.offerName = offer.Name || '';
                        this.offerStatus = offer.Offer_Status__c || 'Draft';
                        this.isActive = offer.Is_Active__c || false;
                        this.countryCode = offer.Country_Code__c || this.parseCountryCodeFromName(offer.Name) || '';
                        this._syncLocaleFromCountry();
                    }
                }

                this.prefillFromVersion(version);
                this._pendingSourceProducts = version.Source_Products__c || '';
                this.resolveSourceProductIds();
                this.applyEditableName();
            }
        } catch (error) {
            console.error('Error loading version:', error);
        } finally {
            this.isLoading = false;
        }
    }

    async loadSourceVersion() {
        if (!this._sourceVersionId) return;
        this.isLoading = true;
        try {
            const version = await getVersionById({ versionId: this._sourceVersionId });
            if (!version) return;

            // Load parent offer for name / status
            if (version.Offer_Lookup__c) {
                this._recordId = version.Offer_Lookup__c;
                const offer = await getOfferById({ offerId: version.Offer_Lookup__c });
                if (offer) {
                    this.existingOfferName = offer.Name || '';
                    this.offerName = offer.Name || '';
                    this.offerStatus = offer.Offer_Status__c || 'Draft';
                    this.isActive = offer.Is_Active__c || false;
                    this.countryCode = offer.Country_Code__c
                        ? offer.Country_Code__c.replace(/,+$/, '')
                        : this.parseCountryCodeFromName(offer.Name) || '';
                    this._syncLocaleFromCountry();
                }
            }

            // Prefill fields from source version
            this.prefillFromVersion(version);
            this._pendingSourceProducts = version.Source_Products__c || '';
            this.resolveSourceProductIds();
            this.loadMdAttributes();

            if (this.wizardMode === 'new-version' || this.wizardMode === 'clone') {
                // Clear dates so user must set new valid period
                this.validFrom = '';
                this.validTo = '';
                // Force validation errors visible so user knows dates are required
                this.showValidationErrors = true;
            }

            // new-version: fields fully editable, treat as new (no currentVersionSfId)
            if (this.wizardMode === 'new-version') {
                this.currentVersionSfId = '';
                this.currentVersionStatus = 'Draft';
                this.currentScheduleStatus = null;
                this.statusLocked = false;
            }

            // edit: load as if editing that specific version
            if (this.wizardMode === 'edit') {
                this.currentVersionSfId = version.Id || '';
                this.currentVersionStatus = version.Version_Status__c || 'Draft';
                this.currentScheduleStatus = version.Schedule_Status__c || null;
                this.statusLocked = false;
                this.applyEditableName();
            }

            // clone: same as new-version
            if (this.wizardMode === 'clone') {
                this.currentVersionSfId = '';
                this.currentVersionStatus = 'Draft';
                this.currentScheduleStatus = null;
                this.statusLocked = false;
            }
        } catch (error) {
            // eslint-disable-next-line no-console
            console.error('loadSourceVersion error:', error);
        } finally {
            this.isLoading = false;
        }
    }

    // --- WIRES ---

    @wire(getActiveProducts)
    wiredProducts({ data, error }) {
        if (data) {
            // MERGE 2026-09-14 FIX: OfferController.getActiveProducts returns a pre-assembled map
            // (customerType joined from the junction, productTypeName as a string) — NOT raw Product2
            // fields. Reading p.Customer_Type__c / p.RecordType here left customerType empty, which
            // made the customer-type filter reject every product family. Read the map keys instead.
            this.allProducts = data.map(p => ({
                id: p.Id,
                name: p.Name,
                family: p.Family,
                familyOfNeeds: p.Family_of_Needs__c,
                customerType: p.customerType || '',
                recordType: p.productTypeName || ''
            }));
            this.resolveSourceProductIds();
        }
        if (error) {
            console.error('Error loading products:', error);
        }
    }

    resolveSourceProductIds() {
        if (!this._pendingSourceProducts || this.allProducts.length === 0) return;
        const names = this._pendingSourceProducts.split(',').map(n => n.trim()).filter(Boolean);
        this.selectedProductIds = this.allProducts
            .filter(p => names.includes(p.name))
            .map(p => p.id);
        this._pendingSourceProducts = '';
    }

    @wire(getProductFamilyValues)
    wiredFamilies({ data, error }) {
        if (data) {
            this.allProductFamilies = data;
        }
        if (error) {
            console.error('Error loading product families:', error);
        }
    }

    @wire(getCustomerTypeOptions)
    wiredCustomerTypes({ data, error }) {
        if (data) {
            this.customerTypeDictOptions = data;
            this.ctNameById = data.reduce((acc, o) => {
                acc[o.id] = o.name;
                return acc;
            }, {});
        }
        if (error) {
            console.error('Error loading customer types:', error);
        }
    }

    @wire(getProductFamilyCustomerTypes)
    wiredProductFamilyCustomerTypes({ data, error }) {
        if (data) {
            this.productFamilyCustomerTypes = data;
        }
        if (error) {
            console.error('Error loading product-family customer types:', error);
        }
    }

    @wire(getProductFamilyByRecordType)
    wiredProductFamilyByRecordType({ data, error }) {
        if (data) {
            this.productFamilyByRecordType = data;
        }
        if (error) {
            console.error('Error loading product families by record type:', error);
        }
    }

    // --- GETTERS ---

    get isEditMode() {
        return this.wizardMode === 'edit' || (!!this._recordId && !this.wizardMode);
    }

    get isCloneMode() {
        return this.wizardMode === 'clone';
    }

    get isNewVersionMode() {
        return this.wizardMode === 'new-version';
    }

    get showWizardModeBadge() {
        return this.isEditMode || this.isCloneMode || this.isNewVersionMode;
    }

    get wizardModeBadgeLabel() {
        if (this.isCloneMode) return 'Clone';
        if (this.isNewVersionMode) return 'New Version';
        return 'Edit Mode';
    }

    get modalTitle() {
        // Mode is shown via the header badge (Edit Mode / Clone / New Version) — title is the name only.
        if (this.wizardMode === 'new-version' || this.wizardMode === 'clone' || this.wizardMode === 'edit') {
            return this.existingOfferName || this.generatedOfferName;
        }
        return this.isExistingOffer ? this.existingOfferName : this.generatedOfferName;
    }

    get isExistingOffer() {
        return !!this._recordId || !!this._versionId;
    }

    get isOfferNameReadOnly() {
        return this.isIdentityReadOnly || this.areFieldsReadOnly;
    }

    get isVersionContext() {
        return !!this._versionId;
    }

    get canEditStatus() {
        return this.isExistingOffer && !this.statusLocked;
    }

    get isActiveLocked() {
        if (!this.isExistingOffer) return true;
        return this.statusLocked;
    }

    get statusBadgeClass() {
        const base = 'status-badge';
        if (this.offerStatus === 'Active') return base + ' status-active';
        if (this.offerStatus === 'Inactive') return base + ' status-inactive';
        if (this.offerStatus === 'Decommissioned') return base + ' status-decommissioned';
        return base + ' status-draft';
    }

    get statusDisplayLabel() {
        return this.offerStatus === 'Draft' ? 'Draft' : this.offerStatus;
    }

    get offerStatusOptions() {
        const options = [
            { label: 'Draft', value: 'Draft' },
            { label: 'Active', value: 'Active' },
            { label: 'Inactive', value: 'Inactive' },
            { label: 'Decommissioned', value: 'Decommissioned' }
        ];
        return options.map(o => ({
            ...o,
            selected: o.value === this.offerStatus
        }));
    }

    // Version status getters
    get versionStatusBadgeClass() {
        const base = 'version-status-badge';
        if (this.currentVersionStatus === 'Active')      return base + ' version-active';
        if (this.currentVersionStatus === 'Ready')       return base + ' version-ready';
        if (this.currentVersionStatus === 'Scheduled')   return base + ' version-scheduled-activation';
        if (this.currentVersionStatus === 'Deactivated') return base + ' version-deactivated';
        if (this.currentScheduleStatus === 'Scheduled for Deactivation') return base + ' version-scheduled-deactivation';
        return base + ' version-draft';
    }

    get isVersionInUse() {
        return this.currentVersionStatus === 'Active';
    }

    get isVersionReady() {
        return this.currentVersionStatus === 'Ready';
    }

    get isVersionDraft() {
        return this.currentVersionStatus === 'Draft';
    }

    get isVersionScheduledActivation() {
        return this.currentVersionStatus === 'Scheduled';
    }

    get isVersionScheduledDeactivation() {
        return this.currentScheduleStatus === 'Scheduled for Deactivation';
    }

    get isVersionDeactivated() {
        return this.currentVersionStatus === 'Deactivated';
    }

    // A version tagged for deactivation is still serving live traffic — treat as In Use for read-only purposes
    get isVersionEffectivelyInUse() {
        return this.isVersionInUse || this.isVersionScheduledDeactivation;
    }

    get areFieldsReadOnly() {
        return this.isVersionEffectivelyInUse || this.isVersionReady
            || this.isVersionScheduledActivation || this.isVersionDeactivated;
    }

    // True when the version is non-Draft but still allows date + URL edits.
    // ScheduledDeactivation versions are read-only — no edits permitted.
    get isLimitedEditMode() {
        return this.wizardMode === 'edit'
            && (this.isVersionReady || this.isVersionScheduledActivation);
    }

    // Modify action on a live (Active) version: CTA/REG stay editable and Valid To
    // can be extended or shortened (future dates only). Valid From and all Properties
    // stay locked — this is a direct overwrite in place, no new version is created.
    get isActiveModifyMode() {
        return this.wizardMode === 'edit' && this.isVersionInUse;
    }

    get areDatesReadOnly() {
        if (this.isLimitedEditMode) return false;
        return this.areFieldsReadOnly;
    }

    // Valid From is never editable on a live version — it is already in the past.
    get isValidFromReadOnly() {
        return this.areDatesReadOnly;
    }

    // Valid To is editable in limited-edit mode and on an active-modify (extend/shorten).
    get isValidToReadOnly() {
        if (this.isActiveModifyMode) return false;
        return this.areDatesReadOnly;
    }

    get areCtaFieldsReadOnly() {
        if (!this.isExistingOffer) return false;
        if (this.isLimitedEditMode) return false;
        if (this.isActiveModifyMode) return false;
        return this.isVersionEffectivelyInUse || this.isVersionScheduledActivation || this.isVersionDeactivated;
    }

    get showCtaUpdateButton() {
        return this.isExistingOffer && (this.isVersionDraft || this.isVersionReady) && this.currentVersionSfId;
    }

    get countryCodeOptions() {
        return [
            { label: 'PL', value: 'PL' },
            { label: 'PT', value: 'PT' },
            { label: 'ES', value: 'ES' }
        ];
    }

    get localeOptions() {
        const options = (this._activeLocales || [])
            .filter(l => {
                const cc = this._countryFromLocaleName(l.Name);
                return !cc || OFFER_COUNTRY_CODES.has(cc);
            })
            .map(l => ({
                label: localeDisplay(l.Name, this._localeLabels),
                value: l.Id
            }));
        if (this.selectedLocaleId && !options.some(o => o.value === this.selectedLocaleId)) {
            options.unshift({
                label: `${localeDisplay(this.selectedLocaleName, this._localeLabels) || 'Current locale'} (inactive)`,
                value: this.selectedLocaleId
            });
        }
        return options;
    }

    get selectedLocaleHelp() {
        return this.selectedLocaleName ? localeDisplay(this.selectedLocaleName, this._localeLabels) : '';
    }

    get summaryLocale() {
        return localeDisplay(this.selectedLocaleName, this._localeLabels) || this.selectedLocaleName || '—';
    }

    // Offer Identity fields (Name, CountryCode) stay editable while the offer has never
    // left Draft, so a draft saved with only a name can be completed later.
    get isIdentityReadOnly() {
        if (this.wizardMode === 'new-version' || this.wizardMode === 'clone') return true;
        if (!this.isExistingOffer) return false;
        return this.offerStatus !== 'Draft' || !this.isVersionDraft;
    }

    // Parts that are not filled in yet are left out of the name.
    get generatedOfferName() {
        const cc = (this.countryCode || '').replace(/,+$/, '');
        const pf = this.selectedProductFamily ? this.toCamelCase(this.selectedProductFamily) : '';
        const name = this.offerName ? this.toCamelCase(this.offerName) : '';
        return ['OFR', cc, pf, name].filter(Boolean).join('_');
    }

    // Recovers the typed name from a saved OFR_<Country>_<Family>_<Name>.
    shortOfferName(fullName) {
        let s = fullName || '';
        if (s.startsWith('OFR_')) s = s.slice(4);
        s = s.replace(/^(\{\{[^}]*\}\}_)+/, '');
        const cc = (this.countryCode || '').replace(/,+$/, '');
        if (cc && s.startsWith(`${cc}_`)) s = s.slice(cc.length + 1);
        s = s.replace(/^(\{\{[^}]*\}\}_)+/, '');
        const pf = this.selectedProductFamily ? this.toCamelCase(this.selectedProductFamily) : '';
        if (pf && s.startsWith(`${pf}_`)) s = s.slice(pf.length + 1);
        return s.replace(/^\{\{[^}]*\}\}$/, '');
    }

    applyEditableName() {
        if (this.isExistingOffer && !this.isIdentityReadOnly) {
            this.offerName = this.shortOfferName(this.existingOfferName);
        }
    }

    // Edits on a non-Draft version (Ready/Scheduled dates and links, Active modify)
    // keep their full checks; everything else is a Draft that saves with only a name.
    get isDraftFlow() {
        return !this.isLimitedEditMode && !this.isActiveModifyMode;
    }

    // Date getters
    // Today in the user's own calendar (the UTC date is a day off around midnight).
    get todayDate() {
        const d = new Date();
        const mm = String(d.getMonth() + 1).padStart(2, '0');
        const dd = String(d.getDate()).padStart(2, '0');
        return `${d.getFullYear()}-${mm}-${dd}`;
    }

    get validToMin() {
        // Active-modify: Valid To can be today (the version then ends tonight) or later.
        if (this.isActiveModifyMode) {
            return this.validFrom && this.validFrom > this.todayDate ? this.validFrom : this.todayDate;
        }
        return this.validFrom || this.todayDate;
    }

    get dateValidationError() {
        if (!this.showValidationErrors) return '';
        if (this.fullValidation && !this.validFrom) return 'Valid From date is required.';
        if (this.fullValidation && !this.validTo) return 'Valid To date is required.';
        if (!this.validFrom || !this.validTo) {
            if (!this.isExistingOffer && this.validFrom && this.validFrom < this.todayDate) return 'Valid From cannot be in the past.';
            if (!this.isExistingOffer && this.validTo && this.validTo < this.todayDate) return 'Valid To cannot be in the past.';
            return '';
        }
        if (!this.isExistingOffer && this.validFrom < this.todayDate) return 'Valid From cannot be in the past.';
        if (!this.isExistingOffer && this.validTo < this.todayDate) return 'Valid To cannot be in the past.';
        if (this.isActiveModifyMode && this.validTo < this.todayDate) return 'Valid To cannot be in the past.';
        if (this.validTo < this.validFrom) return 'Valid To cannot be earlier than Valid From.';
        return '';
    }

    get customerTypeError() {
        if (!this.showValidationErrors || !this.fullValidation) return false;
        return this.selectedCustomerTypes.length === 0;
    }

    get isStep1() { return this.currentStep === 1; }
    get isStep2() { return this.currentStep === 2; }
    get isStep3() { return this.currentStep === 3; }
    get isStep4() { return this.currentStep === 4; }

    // ---- Offer Attributes editable properties, sourced from the Marketing Dictionary ----

    // Maps Marketing Dictionary Parameter_Type__c → the input widget rendered in Step 2.
    // Number / Currency / Percent all use the number input (the wizard's existing
    // entry pattern); Picklist → combobox; Checkbox → checkbox; everything else → text.
    buildMdParamViewModel(a) {
        const type = a.type || 'Text';
        const isNumber = type === 'Number' || type === 'Currency' || type === 'Percent';
        const isPicklist = type === 'Picklist';
        const isCheckbox = type === 'Checkbox';
        const isDate = type === 'Date';
        // MERGE 2026-09-14: textarea widget + per-param read-only + description (from Filip's version).
        // Every attribute is filled in by the operator on the offer itself.
        const isTextarea = type === 'Textarea';
        const isWeighted = a.impactsAttractiveness === true;
        const weightValue = a.attractivenessWeight !== undefined && a.attractivenessWeight !== null ? Number(a.attractivenessWeight) : null;
        // RANGE: a Range attribute renders a dual-handle slider hard-clamped to the reference
        // [min,max]. Its value is stored as two fields (<base>_Min__c/<base>_Max__c) by naming
        // convention, not under the base fieldApiName, so it is excluded from the isText fallback.
        const isRange = type === 'Range';
        const isText = !isNumber && !isPicklist && !isCheckbox && !isDate && !isTextarea && !isRange;
        const field = a.fieldApiName;
        const stored = field !== undefined && field !== null ? this.offerParams[field] : undefined;
        // RANGE: derive the paired field names + clamp bounds; seed the current selection from
        // stored values, falling back to the reference bounds (full range) when unset.
        const { minField, maxField } = this._rangeFieldNames(field);
        const referenceMin = a.referenceValueMin;
        const referenceMax = a.referenceValueMax;
        const storedMin = minField ? this.offerParams[minField] : undefined;
        const storedMax = maxField ? this.offerParams[maxField] : undefined;
        const { boundHint, outsideBound } = this._referenceGuidance(a.boundMin, a.boundMax, stored);
        return {
            key: a.ruleId || a.attributeId,
            field,
            label: a.label,
            helpText: a.helpText,
            description: a.description,
            isRequired: a.isRequired === true || isWeighted,
            isWeighted,
            weightValue: weightValue === null ? 0 : weightValue,
            weightLabel: weightValue === null ? '' : `${Math.round(weightValue * 100)}%`,
            weightHelpText: ATTR_WEIGHT_HELP,
            // RANGE: range values persist via their dedicated Min/Max fields, so treat them as
            // mapped regardless of whether the base fieldApiName resolves to a writable field.
            isMapped: isRange ? true : (a.isMapped === true),
            isNumber,
            isPicklist,
            isCheckbox,
            isDate,
            isTextarea,
            isRange,
            isText,
            disabled: this.areFieldsReadOnly,
            currentValue: stored !== undefined ? stored : (isCheckbox ? false : ''),
            comboOptions: (a.picklistOptions || []).map(o => ({ label: o, value: o })),
            // RANGE slider bindings (hard clamp = reference [min,max]).
            minField,
            maxField,
            referenceMin,
            referenceMax,
            boundHint,
            outsideBound,
            currentMin: storedMin !== undefined && storedMin !== null ? storedMin : referenceMin,
            currentMax: storedMax !== undefined && storedMax !== null ? storedMax : referenceMax
        };
    }

    // Reference ranges only guide the user: any value can be entered, and a value past the
    // range simply scores as the edge of the range.
    _referenceGuidance(lo, hi, value) {
        const hasLo = lo !== undefined && lo !== null;
        const hasHi = hi !== undefined && hi !== null;
        const fmt = n => Number(n).toLocaleString();
        let boundHint = '';
        if (hasLo && hasHi) boundHint = `Reference range ${fmt(lo)} – ${fmt(hi)}`;
        else if (hasLo) boundHint = `Reference minimum ${fmt(lo)}`;
        else if (hasHi) boundHint = `Reference maximum ${fmt(hi)}`;
        const num = value === undefined || value === null || value === '' ? NaN : Number(value);
        const outsideBound = !Number.isNaN(num) && ((hasLo && num < Number(lo)) || (hasHi && num > Number(hi)));
        return { boundHint, outsideBound };
    }

    // RANGE: build the paired Offer_Version__c field names from a base fieldApiName by naming
    // convention (decision 2a): "Foo__c" → { minField: "Foo_Min__c", maxField: "Foo_Max__c" }.
    // TEST WIRING: until per-attribute _Min__c/_Max__c fields are created, a Range attribute
    // whose Parameter_API_Name__c is one of these existing amount fields reuses the existing
    // Minimal_Amount__c / Maximum_Amount__c pair (already in save + prefill paths), so the
    // full flow can be exercised with zero new metadata. Remove this map when going live.
    _rangeFieldNames(baseField) {
        if (!baseField) return { minField: null, maxField: null };
        const overrides = {
            minimal_amount__c: { minField: 'Minimal_Amount__c', maxField: 'Maximum_Amount__c' },
            maximum_amount__c: { minField: 'Minimal_Amount__c', maxField: 'Maximum_Amount__c' }
        };
        const override = overrides[baseField.toLowerCase()];
        if (override) return override;
        const stem = baseField.replace(/__c$/i, '');
        return { minField: `${stem}_Min__c`, maxField: `${stem}_Max__c` };
    }

    // All visible MD attributes for the family as editable view-models, in rule order.
    get mdParamViewModels() {
        return (this.mdAttributes || [])
            .filter(a => a.fieldApiName)
            .map(a => this.buildMdParamViewModel(a));
    }

    // Weighted attributes come first (largest weight on top), then the other required ones.
    // The last weighted attribute takes a full row when it would otherwise share a row with
    // a required one, so the required attributes always start on a new line.
    get requiredParams() {
        const required = this.mdParamViewModels.filter(p => p.isRequired);
        const weighted = required.filter(p => p.isWeighted).sort((x, y) => y.weightValue - x.weightValue);
        const others = required.filter(p => !p.isWeighted);
        const half = 'slds-col slds-size_1-of-1 slds-medium-size_1-of-2 slds-p-vertical_x-small';
        const full = 'slds-col slds-size_1-of-1 slds-p-vertical_x-small';
        const closesGroup = i => i === weighted.length - 1 && weighted.length % 2 === 1 && others.length > 0;
        return [
            ...weighted.map((p, i) => ({ ...p, colClass: closesGroup(i) ? full : half })),
            ...others.map(p => ({ ...p, colClass: half }))
        ];
    }

    get optionalParams() {
        return this.mdParamViewModels.filter(p => !p.isRequired);
    }

    get hasRequiredParams() {
        return this.requiredParams.length > 0;
    }

    get hasOptionalParams() {
        return this.optionalParams.length > 0;
    }

    get hasVisibleParams() {
        // MERGE 2026-09-14: keep the section visible during the async fetch so the spinner shows.
        return this.mdParamViewModels.length > 0 || this.isLoadingAttributes;
    }

    // Custom attributes that have no dedicated Offer_Version__c field. Their values
    // are persisted as JSON in Additional_Parameters__c, keyed by fieldApiName.
    get unmappedParams() {
        return this.mdParamViewModels.filter(p => !p.isMapped);
    }

    get optionalToggleLabel() {
        return this.showOptionalParams ? 'Hide Optional properties' : 'Show Optional properties';
    }

    get optionalToggleIcon() {
        return this.showOptionalParams ? 'utility:chevrondown' : 'utility:chevronright';
    }

    get summaryParams() {
        const rows = [];
        this.mdParamViewModels.forEach(p => {
            if (p.isRange) {
                // RANGE: values live under the Min/Max fields, not the base field.
                const lo = this.offerParams[p.minField];
                const hi = this.offerParams[p.maxField];
                if ((lo !== undefined && lo !== null) || (hi !== undefined && hi !== null)) {
                    rows.push({
                        field: p.field || p.key,
                        label: p.label,
                        displayValue: `${lo ?? '?'} – ${hi ?? '?'}`
                    });
                }
                return;
            }
            const val = this.offerParams[p.field];
            if (val !== undefined && val !== '' && val !== null && val !== false) {
                rows.push({ field: p.field, label: p.label, displayValue: String(val) });
            }
        });
        return rows;
    }

    // Reference Properties card: read-only benchmark values from the Marketing Dictionary.
    // Prefer an explicit referenceValue; fall back to a bound range so the panel still
    // surfaces dictionary guidance when only min/max benchmarks exist.
    get mdAttributeViewModels() {
        return (this.mdAttributes || [])
            .map(a => {
                let displayValue = a.referenceValue;
                if (displayValue === null || displayValue === undefined || displayValue === '') {
                    const hasLo = a.boundMin !== null && a.boundMin !== undefined && a.boundMin !== '';
                    const hasHi = a.boundMax !== null && a.boundMax !== undefined && a.boundMax !== '';
                    if (hasLo || hasHi) {
                        const fmt = n => Number(n).toLocaleString();
                        if (hasLo && hasHi) displayValue = `${fmt(a.boundMin)} – ${fmt(a.boundMax)}`;
                        else if (hasLo) displayValue = `min ${fmt(a.boundMin)}`;
                        else displayValue = `max ${fmt(a.boundMax)}`;
                    } else if (
                        a.referenceValueMin !== null && a.referenceValueMin !== undefined
                        && a.referenceValueMax !== null && a.referenceValueMax !== undefined
                    ) {
                        displayValue = `${a.referenceValueMin} – ${a.referenceValueMax}`;
                    }
                }
                if (displayValue === null || displayValue === undefined || displayValue === '') {
                    return null;
                }
                return {
                    key: a.ruleId || a.attributeId,
                    label: a.label,
                    helpText: a.helpText,
                    displayValue: String(displayValue)
                };
            })
            .filter(Boolean);
    }

    get hasMdAttributes() {
        return this.mdAttributeViewModels.length > 0;
    }

    // Keep the Reference Properties panel on Attributes whenever a family is selected
    // (redesign only — never drop the component from the step).
    get showReferencePropertiesPanel() {
        return this.hasProductFamilySelected;
    }
    get isLastStep() { return this.currentStep === this.totalSteps; }

    get canSaveAndActivate() {
        return this.isVersionDraft || this.isVersionReady;
    }
    get showBackButton() { return this.currentStep > 1; }
    get showNextButton() { return this.currentStep < this.totalSteps; }

    // ---- Attractiveness scoring (mirror of OfferAttractivenessCalculator.cls) ----

    get attractivenessScore() {
        return this.computeAttractiveness();
    }

    get hasAttractivenessScore() {
        return this.attractivenessScore !== null;
    }

    get attractivenessScoreDisplay() {
        const s = this.attractivenessScore;
        return s === null || Number.isNaN(s) ? '0.00' : s.toFixed(2);
    }

    @track _dictionaryScore = null;
    @track _scoreIssues = [];

    get scoreIssueList() {
        return this._scoreIssues.map((text, i) => ({ key: `issue-${i}`, text }));
    }

    get hasScoreIssues() {
        return this._scoreIssues.length > 0;
    }

    computeAttractiveness() {
        return this._dictionaryScore;
    }

    scheduleScoreRefresh() {
        clearTimeout(this._scoreTimer);
        this._scoreTimer = setTimeout(() => this.refreshScore(), 300);
    }

    async refreshScore() {
        const family = this.selectedProductFamily;
        if (!family) {
            this._dictionaryScore = null;
            this._scoreIssues = [];
            return;
        }
        try {
            const params = { ...this.offerParams };
            const [score, issues] = await Promise.all([
                scoreOffer({ family, params }),
                scoreIssues({ family, params })
            ]);
            this._dictionaryScore = score === null || score === undefined ? null : Number(score);
            this._scoreIssues = issues || [];
        } catch (e) {
            this._dictionaryScore = null;
            this._scoreIssues = [];
        }
    }

    get wizardSteps() {
        const labels = ['Offer Properties', 'Offering', 'Offer Attributes', 'Summary'];
        return labels.map((label, idx) => {
            const stepNum = idx + 1;
            return {
                value: stepNum,
                label,
                progressValue: String(stepNum)
            };
        });
    }

    get wizardCurrentStepValue() {
        return String(this.currentStep);
    }

    // Name→Id for MD Customer Type definitions (save still uses dictionary Ids).
    get _customerTypeIdByName() {
        const map = {};
        (this.customerTypeDictOptions || []).forEach(o => {
            if (o && o.name) map[o.name] = o.id;
        });
        return map;
    }

    // Same source as Campaign Wizard: unique CT names linked to active product families.
    // Intersect with MD Customer Type definitions so orphan / unconfigured names stay out.
    get _offeringCustomerTypeNames() {
        const types = new Set();
        Object.values(this.productFamilyCustomerTypes || {}).forEach(arr => {
            (arr || []).forEach(ct => types.add(ct));
        });
        const defined = this._customerTypeIdByName;
        return [...types].filter(name => defined[name]).sort();
    }

    // Legacy badge getter kept for any remaining callers.
    get customerTypeOptions() {
        const readOnly = this.areFieldsReadOnly;
        return this._offeringCustomerTypeNames.map(name => {
            const id = this._customerTypeIdByName[name];
            const isSelected = this.selectedCustomerTypes.includes(id);
            return {
                value: id,
                label: name,
                className: isSelected
                    ? 'ct-badge ct-badge-selected'
                    : (readOnly ? 'ct-badge ct-badge-unselected' : 'ct-badge ct-badge-unselected')
            };
        });
    }

    // Campaign Wizard–aligned Customer Type pills (all linked CTs stay visible).
    get offerCustomerTypeFilterOptions() {
        const readOnly = this.areFieldsReadOnly;
        const idByName = this._customerTypeIdByName;
        const options = this._offeringCustomerTypeNames.map(name => {
            const id = idByName[name];
            const isSelected = this.selectedCustomerTypes.includes(id);
            let className = 'pf-filter-pill';
            if (isSelected) className += ' pf-filter-pill-active';
            if (readOnly) className += ' pf-filter-pill-disabled';
            return {
                value: id,
                label: name,
                isSelected,
                isDisabled: readOnly,
                className
            };
        });
        // Keep a previously saved CT visible if it is no longer linked to any family.
        (this.selectedCustomerTypes || []).forEach(id => {
            if (options.some(o => o.value === id)) return;
            const name = this.ctNameById[id] || id;
            options.unshift({
                value: id,
                label: `${name} (inactive)`,
                isSelected: true,
                isDisabled: readOnly,
                className: readOnly
                    ? 'pf-filter-pill pf-filter-pill-active pf-filter-pill-disabled'
                    : 'pf-filter-pill pf-filter-pill-active'
            });
        });
        return options;
    }

    // Offers target Products only — Service is shown disabled for parity with the wizard filter bar.
    get offerRecordTypeFilterOptions() {
        return [
            {
                value: 'Product',
                label: 'Product',
                isSelected: true,
                isDisabled: false,
                title: 'Offers target Product record types',
                className: 'pf-filter-pill pf-filter-pill-active'
            },
            {
                value: 'Service',
                label: 'Service',
                isSelected: false,
                isDisabled: true,
                title: 'Offers cannot target Service record types',
                className: 'pf-filter-pill pf-filter-pill-disabled'
            }
        ];
    }

    get showOfferProductFamilyGuide() {
        return this.selectedCustomerTypes.length === 0;
    }

    get offerProductFamilyRadios() {
        return this.filteredProductFamilyOptions.map(f => ({
            label: f.label,
            value: f.value,
            checked: this.selectedProductFamily === f.value,
            inputId: `offer-pf-${f.value.replace(/[^a-zA-Z0-9_-]/g, '_')}`
        }));
    }

    get showOfferNoFamilies() {
        return !this.showOfferProductFamilyGuide && this.offerProductFamilyRadios.length === 0;
    }

    get summaryCustomerType() {
        if (this.selectedCustomerTypes.length === 0) return 'None';
        return this.selectedCustomerTypes
            .map(id => this.ctNameById[id] || id)
            .join(', ');
    }

    // Product Families: Campaign Wizard logic — Product record type ∩ selected customer type
    // via getProductFamilyCustomerTypes / getProductFamilyByRecordType.
    get filteredProductFamilyOptions() {
        if (this.selectedCustomerTypes.length === 0) {
            return [];
        }
        const selectedNames = this.selectedCustomerTypes
            .map(id => this.ctNameById[id])
            .filter(Boolean);
        const productRtFamilies = this.productFamilyByRecordType?.Product
            || this.productFamilyByRecordType?.product
            || null;
        let families = Array.isArray(productRtFamilies) && productRtFamilies.length
            ? [...productRtFamilies]
            : [...this.allProductFamilies];

        families = families.filter(family => {
            const types = this.productFamilyCustomerTypes[family] || [];
            return selectedNames.some(name => types.includes(name));
        });

        return families.sort().map(f => ({ label: f, value: f }));
    }

    get hasProductFamilySelected() {
        return !!this.selectedProductFamily;
    }

    get availableProductOptions() {
        let products = this.allProducts.filter(p =>
            p.family === this.selectedProductFamily && this.productIsOfferRecordType(p)
        );

        if (this.selectedCustomerTypes.length > 0) {
            products = products.filter(p => this.productMatchesCustomerType(p));
        }

        return products.map(p => ({ label: p.name, value: p.id }));
    }

    get lockedProductIds() {
        const options = this.availableProductOptions;
        if (options.length === 1) {
            return options.map(p => p.value);
        }
        return [];
    }

    get summarySourceProducts() {
        if (!this.selectedProductIds || this.selectedProductIds.length === 0) return 'None';
        const names = this.allProducts
            .filter(p => this.selectedProductIds.includes(p.id))
            .map(p => p.name);
        return names.length > 3
            ? names.slice(0, 3).join(', ') + ` (+${names.length - 3} more)`
            : names.join(', ');
    }

    // --- HELPERS ---

    productMatchesCustomerType(product) {
        if (!product.customerType) return false;
        const productTypes = product.customerType.split(';').map(t => t.trim());
        // selectedCustomerTypes are dictionary Ids; product customer types are names.
        const selectedNames = this.selectedCustomerTypes.map(id => this.ctNameById[id]);
        return selectedNames.some(name => name && productTypes.includes(name));
    }

    // Offers only bind Product-typed catalog items. Empty recordType is treated as Product
    // so legacy rows without productTypeName still appear.
    productIsOfferRecordType(product) {
        const rt = (product.recordType || '').trim().toLowerCase();
        return !rt || rt === 'product';
    }

    toCamelCase(str) {
        if (!str) return '';
        return str.trim().split(/\s+/).map(word =>
            word.charAt(0).toUpperCase() + word.slice(1)
        ).join('');
    }

    parseCountryCodeFromName(name) {
        if (!name) return '';
        const parts = name.split('_');
        return parts.length >= 2 ? parts[1] : '';
    }

    // Draft save: only the offer name is needed; dates are checked only once typed.
    validateDraft() {
        this.showValidationErrors = true;
        this.fullValidation = false;
        if (!this.offerName) return false;
        return this.validateTypedDates();
    }

    validateTypedDates() {
        if (!this.isExistingOffer && this.validFrom && this.validFrom < this.todayDate) return false;
        if (!this.isExistingOffer && this.validTo && this.validTo < this.todayDate) return false;
        if (this.validFrom && this.validTo && this.validTo < this.validFrom) return false;
        return true;
    }

    // Everything activation needs, as labels, for one clear message.
    missingForActivation() {
        const missing = [];
        if (!this.offerName) missing.push('Offer Name');
        if (!this.selectedLocaleId && !this.countryCode) missing.push('Locale');
        if (!this.validFrom) missing.push('Valid From');
        if (!this.validTo) missing.push('Valid To');
        if (this.selectedCustomerTypes.length === 0) missing.push('Customer Type');
        if (!this.selectedProductFamily) missing.push('Product Family');
        else if (!this.selectedProductIds || this.selectedProductIds.length === 0) missing.push('Source Products');
        this.requiredParams.forEach(p => {
            if (p.isCheckbox) return;
            if (p.isRange) {
                const lo = this.offerParams[p.minField];
                const hi = this.offerParams[p.maxField];
                if (lo === undefined || lo === null || hi === undefined || hi === null) missing.push(p.label);
                return;
            }
            const val = this.offerParams[p.field];
            if (val === undefined || val === '' || val === null) missing.push(p.label);
        });
        return missing;
    }

    validateStep1() {
        this.showValidationErrors = true;
        this.fullValidation = true;

        if (!this.offerName) return false;
        if (!this.selectedLocaleId && !this.countryCode) return false;
        if (!this.validFrom) return false;
        if (!this.validTo) return false;
        if (!this.isExistingOffer && this.validFrom < this.todayDate) return false;
        if (!this.isExistingOffer && this.validTo < this.todayDate) return false;
        if (this.isActiveModifyMode && this.validTo < this.todayDate) return false;
        if (this.validTo < this.validFrom) return false;

        return true;
    }

    validateOfferingStep() {
        this.showValidationErrors = true;
        this.fullValidation = true;
        if (this.selectedCustomerTypes.length === 0) return false;
        if (!this.selectedProductFamily) return false;
        if (!this.selectedProductIds || this.selectedProductIds.length === 0) return false;
        return true;
    }

    validateStep2() {
        return this.validateAttributesStep();
    }

    validateAttributesStep() {
        const required = this.requiredParams;
        if (required.length === 0) return true;
        return required.every(p => {
            if (p.isCheckbox) return true; // a boolean is always "filled"
            if (p.isRange) {
                // RANGE: valid when both bounds are set (seeded to the reference range by default).
                const lo = this.offerParams[p.minField];
                const hi = this.offerParams[p.maxField];
                return lo !== undefined && lo !== null && hi !== undefined && hi !== null;
            }
            const val = this.offerParams[p.field];
            return val !== undefined && val !== '' && val !== null;
        });
    }

    // --- HANDLERS: Status Control ---

    handleStatusChange(event) {
        const newValue = event.target.value;

        if (newValue === 'Inactive') {
            this.pendingStatusValue = newValue;
            this.showDeactivateConfirm = true;
            event.target.value = this.offerStatus;
            return;
        }

        if (newValue === 'Decommissioned') {
            this.pendingStatusValue = newValue;
            this.showDecommissionConfirm = true;
            event.target.value = this.offerStatus;
            return;
        }

        if (newValue === 'Active') {
            this.performActivation();
            return;
        }

        this.offerStatus = newValue;
        this.isActive = false;
    }

    handleActiveToggle(event) {
        if (this.statusLocked) return;

        const checked = event.target.checked;

        if (checked && this.offerStatus !== 'Active') {
            this.offerStatus = 'Active';
            this.performActivation();
        } else if (!checked) {
            this.isActive = false;
            if (this.offerStatus === 'Active') {
                this.offerStatus = 'Inactive';
                this.performDeactivation();
            }
        }
    }

    handlePromoToggle(event) {
        this.isPromo = event.target.checked;
    }

    handleDeactivateCancel() {
        this.showDeactivateConfirm = false;
        this.pendingStatusValue = '';
    }

    async handleDeactivateConfirm() {
        this.showDeactivateConfirm = false;
        await this.performDeactivation();
    }

    async performDeactivation() {
        this.isLoading = true;
        try {
            if (this.recordId) {
                await deactivateOffer({ offerId: this.recordId });
            }
            this.offerStatus = 'Inactive';
            this.isActive = false;
            this.currentVersionStatus = 'Deactivated';
            this.currentScheduleStatus = null;
            this.dispatchEvent(new ShowToastEvent({
                title: 'Offer Deactivated',
                message: 'This offer is now Inactive. The current version is marked Ready and can be reactivated.',
                variant: 'warning'
            }));
        } catch (error) {
            this.offerStatus = 'Active';
            this.isActive = true;
            const msg = error?.body?.message || error?.message || 'Unknown error';
            this.dispatchEvent(new ShowToastEvent({ title: 'Error', message: msg, variant: 'error' }));
        } finally {
            this.isLoading = false;
        }
    }

    handleDecommissionCancel() {
        this.showDecommissionConfirm = false;
        this.pendingStatusValue = '';
    }

    async handleDecommissionConfirm() {
        this.showDecommissionConfirm = false;
        this.isLoading = true;
        try {
            if (this.recordId) {
                await decommissionOffer({ offerId: this.recordId });
            }
            this.offerStatus = 'Decommissioned';
            this.isActive = false;
            this.statusLocked = true;
            this.dispatchEvent(new ShowToastEvent({
                title: 'Offer Decommissioned',
                message: 'This offer has been permanently decommissioned and cannot be activated again.',
                variant: 'warning',
                mode: 'sticky'
            }));
        } catch (error) {
            const msg = error?.body?.message || error?.message || 'Unknown error';
            this.dispatchEvent(new ShowToastEvent({ title: 'Error', message: msg, variant: 'error' }));
        } finally {
            this.isLoading = false;
        }
    }

    async performActivation() {
        this.isLoading = true;
        try {
            if (this.recordId && this.currentVersionId) {
                await activateOffer({ offerId: this.recordId, versionUuid: this.currentVersionId });
            }
            this.offerStatus = 'Active';
            this.isActive = true;
            this.currentVersionStatus = 'Active';
            this.currentScheduleStatus = null;
            this.dispatchEvent(new ShowToastEvent({
                title: 'Offer Activated',
                message: 'This offer version is now Active. The previous active version has been deactivated.',
                variant: 'success'
            }));
        } catch (error) {
            this.offerStatus = 'Draft';
            this.isActive = false;
            const msg = error?.body?.message || error?.message || 'Unknown error';
            this.dispatchEvent(new ShowToastEvent({ title: 'Error', message: msg, variant: 'error' }));
        } finally {
            this.isLoading = false;
        }
    }

    // --- HANDLERS: Date fields ---

    handleValidFromChange(event) {
        this.validFrom = event.target.value;
        if (this.validTo && this.validTo < this.validFrom) {
            this.validTo = '';
        }
    }

    handleValidToChange(event) {
        this.validTo = event.target.value;
    }

    handleCtaUrlChange(event)    { this.ctaUrl    = event.target.value; }
    handleCtaDurlChange(event)   { this.ctaDurl   = event.target.value; }
    handleCtaIntentFocus() {
        if (this.areCtaFieldsReadOnly) return;
        this.ctaIntentDropdownOpen = true;
    }

    handleCtaIntentSearchInput(event) {
        this.ctaIntentSearch = event.target.value || '';
        this.ctaIntentDropdownOpen = true;
        // Typing clears a prior selection until an option is chosen (or exact match on blur).
        if (this.ctaIntent && this.ctaIntentSearch !== this.ctaIntent) {
            this.ctaIntent = '';
        }
    }

    handleCtaIntentKeydown(event) {
        if (event.key === 'Escape') {
            this.ctaIntentDropdownOpen = false;
            this.ctaIntentSearch = this.ctaIntent || '';
            event.target.blur();
            return;
        }
        if (event.key === 'Enter') {
            event.preventDefault();
            const matches = this.filteredCtaIntentOptions;
            if (matches.length === 1) {
                this._applyCtaIntent(matches[0].value);
            } else if (matches.length > 0) {
                const exact = matches.find(m => m.value.toLowerCase() === (this.ctaIntentSearch || '').trim().toLowerCase());
                if (exact) this._applyCtaIntent(exact.value);
            }
        }
        if (event.key === 'ArrowDown') {
            this.ctaIntentDropdownOpen = true;
        }
    }

    handleCtaIntentBlur() {
        // Delay so option click (mousedown) can apply before the list closes.
        // eslint-disable-next-line @lwc/lwc/no-async-operation
        setTimeout(() => {
            this.ctaIntentDropdownOpen = false;
            if (!this.ctaIntent) {
                const exact = (this.ctaIntentOptions || []).find(
                    o => (o.value || '').toLowerCase() === (this.ctaIntentSearch || '').trim().toLowerCase()
                );
                if (exact) {
                    this._applyCtaIntent(exact.value);
                    return;
                }
            }
            this.ctaIntentSearch = this.ctaIntent || this.ctaIntentSearch || '';
        }, 150);
    }

    handleCtaIntentDropdownMouseDown(event) {
        // Keep focus on the input so blur does not race the option click.
        event.preventDefault();
    }

    handleCtaIntentSelect(event) {
        const value = event.currentTarget.dataset.value;
        this._applyCtaIntent(value);
    }

    _applyCtaIntent(value) {
        this.ctaIntent = value || '';
        this.ctaIntentSearch = this.ctaIntent;
        this.ctaIntentDropdownOpen = false;
    }
    handleRegUrlChange(event)    { this.regUrl    = event.target.value; }

    async handleSaveCtaFields() {
        if (!this.currentVersionSfId) return;
        this.isLoading = true;
        try {
            await updateVersionCtaFields({
                versionId: this.currentVersionSfId,
                ctaUrl:    this.ctaUrl    || null,
                ctaDurl:   this.ctaDurl   || null,
                ctaIntent: this.ctaIntent || null,
                regUrl:    this.regUrl    || null
            });
            this.dispatchEvent(new ShowToastEvent({
                title: 'Saved',
                message: 'CTA fields updated successfully.',
                variant: 'success'
            }));
        } catch (error) {
            const msg = error?.body?.message || error?.message || 'Unknown error';
            this.dispatchEvent(new ShowToastEvent({ title: 'Error', message: msg, variant: 'error' }));
        } finally {
            this.isLoading = false;
        }
    }

    // --- HANDLERS: Date overlap ---

    handleOverlapCancel() {
        this.showOverlapConfirm = false;
        this.overlapMode = '';
        this._activeOverlapConfirmed = false;
        this._datesOverlapConfirmed = false;
    }

    // Two scheduled versions cannot share days, so the user has to fix the dates. Overlapping the
    // active version is allowed: the active version is shortened (confirmed in the overlap dialog).
    datesConflictMessage(c) {
        if (!c) return '';
        if (c.hasScheduledOverlap) {
            return `These dates overlap the scheduled version ${c.scheduledName} (${c.scheduledValidFrom} to ${c.scheduledValidTo || 'open end'}). `
                + 'Two scheduled versions cannot run at the same time. Change the dates.';
        }
        return '';
    }

    showDatesConflict(message) {
        this.dispatchEvent(new ShowToastEvent({
            title: 'Dates overlap another version',
            message,
            variant: 'error',
            mode: 'sticky'
        }));
    }

    handleOverlapConfirmAndContinue() {
        this.showOverlapConfirm = false;
        if (this.overlapMode === 'save-dates') {
            this.overlapMode = '';
            this._datesOverlapConfirmed = true;
            this.handleSave(this._pendingActivate, this._pendingCloseAfter);
            return;
        }
        if (this.overlapMode === 'active-valid-to') {
            this.overlapMode = '';
            this._activeOverlapConfirmed = true;
            this.handleSave(this._pendingActivate, this._pendingCloseAfter);
            return;
        }
        if (this.currentStep < this.totalSteps) {
            this.currentStep++;
        }
    }

    get isActiveValidToOverlap() {
        return this.overlapMode === 'active-valid-to';
    }

    get overlapConfirmLabel() {
        return this.isActiveValidToOverlap ? 'Confirm — update schedule' : 'Overwrite — Continue';
    }

    // --- HANDLERS: Navigation ---

    handleWizardStepFocus(event) {
        // Same as Campaign Wizard: path clicks navigate to the focused step.
        const index = parseInt(event.detail?.index, 10);
        if (Number.isNaN(index) || index < 0 || index >= this.totalSteps) {
            return;
        }
        const stepNum = index + 1;
        if (stepNum !== this.currentStep) {
            this.currentStep = stepNum;
        }
    }

    handleWizardStepBlur() {
        // Parity with Campaign Wizard progress-step blur hook (no-op).
    }

    async handleNextStep() {
        if (this.currentStep === 1) {
            const stepOk = this.isDraftFlow
                ? (this.offerName ? this.validateTypedDates() : false)
                : this.validateStep1();
            if (!stepOk) {
                this.showValidationErrors = true;
                this.dispatchEvent(new ShowToastEvent({
                    title: 'Check Offer Properties',
                    message: this.isDraftFlow
                        ? (this.offerName ? 'Fix the validity dates before moving on.' : 'Give the offer a name before moving on.')
                        : 'Please complete Locale, Offer Name, and validity dates before proceeding.',
                    variant: 'error'
                }));
                return;
            }
            this.showValidationErrors = false;

            // Check for date overlap with currently active version when creating/editing versions
            // Editing the Active version itself never overlaps another version here: its Valid From
            // is locked, and a Valid To that runs into a scheduled version is checked on save.
            if (this._recordId && this.validFrom && this.validTo && !this.isActiveModifyMode) {
                try {
                    const overlap = await checkVersionDates({
                        offerId: this._recordId,
                        versionId: this._sourceVersionId || this.currentVersionSfId || null,
                        newValidFrom: this.validFrom,
                        newValidTo: this.validTo
                    });
                    const startsLater = this.validFrom > this.todayDate;
                    const conflict = startsLater ? this.datesConflictMessage(overlap) : '';
                    if (conflict) {
                        this.showDatesConflict(conflict);
                        return; // hold on step 1 until the dates are fixed
                    }
                    if (overlap && overlap.hasActiveOverlap) {
                        // A later start shortens the active version; starting now replaces it on activation.
                        this.overlapMode = 'next-step';
                        this.overlapStartsLater = startsLater;
                        this.overlapCurrentValidFrom = overlap.activeValidFrom || '';
                        this.overlapCurrentValidTo   = overlap.activeValidTo   || '';
                        this.showOverlapConfirm = true;
                        return; // hold on step 1 until user resolves
                    }
                } catch (e) {
                    // non-blocking: skip overlap check on error
                }
            }
        }
        if (this.currentStep === 2) {
            if (!this.isDraftFlow && !this.validateOfferingStep()) {
                this.dispatchEvent(new ShowToastEvent({
                    title: 'Check Offering',
                    message: 'Select a customer type, product family, and assigned products before proceeding.',
                    variant: 'error'
                }));
                return;
            }
            this.showValidationErrors = false;
        }
        if (this.currentStep === 3) {
            if (!this.isDraftFlow && !this.validateAttributesStep()) {
                this.dispatchEvent(new ShowToastEvent({
                    title: 'Check Offer Attributes',
                    message: 'Please complete all required attributes before proceeding.',
                    variant: 'error'
                }));
                return;
            }
            this.showValidationErrors = false;
        }
        if (this.currentStep < this.totalSteps) {
            this.currentStep++;
        }
    }

    handlePreviousStep() {
        if (this.currentStep > 1) {
            this.currentStep--;
        }
    }

    // --- HANDLERS: Step 1 ---

    handleOfferNameChange(event) { this.offerName = event.target.value; }
    handleCountryCodeChange(event) { this.countryCode = event.detail.value; }

    handleLocaleChange(event) {
        this.selectedLocaleId = event.detail.value || '';
        const match = (this._activeLocales || []).find(l => l.Id === this.selectedLocaleId);
        this.selectedLocaleName = match ? match.Name : '';
        const derived = this._countryFromLocaleName(this.selectedLocaleName);
        if (derived && OFFER_COUNTRY_CODES.has(derived)) {
            this.countryCode = derived;
        }
    }

    handleCustomerTypeToggle(event) {
        if (this.areFieldsReadOnly) return;
        const value = event.currentTarget.dataset.value;
        if (!value) return;
        // Campaign Wizard: single-select radio behavior (always one CT).
        this.selectedCustomerTypes = [value];

        if (this.selectedProductFamily) {
            const validFamilies = this.filteredProductFamilyOptions.map(f => f.value);
            if (!validFamilies.includes(this.selectedProductFamily)) {
                this.selectedProductFamily = '';
                this.selectedProductIds = [];
                this.offerParams = {};
                this.mdAttributes = [];
            } else {
                this.autoSelectProducts();
            }
        }
    }

    handleProductFamilyChange(event) {
        if (this.areFieldsReadOnly) return;
        // Combobox uses detail.value; native radios use data-value on the input.
        const value = event.detail?.value ?? event.currentTarget?.dataset?.value ?? event.target?.dataset?.value;
        if (!value) return;
        this.selectedProductFamily = value;
        this.offerParams = {};
        this.autoSelectProducts();
        this.loadMdAttributes();
        this.scheduleScoreRefresh();
    }

    loadMdAttributes() {
        const family = this.selectedProductFamily;
        if (!family) {
            this.mdAttributes = [];
            return;
        }
        // MERGE 2026-09-14: show loading spinner during fetch and seed autopopulate/predefined
        // values into offerParams (from Filip's version). To revert: remove the isLoadingAttributes
        // assignments and the seedAutoValues call.
        this.isLoadingAttributes = true;
        getOfferAttributesForFamily({ familyName: family })
            .then(rows => {
                // Only reflect the response if the family hasn't changed since the call.
                if (this.selectedProductFamily === family) {
                    this.mdAttributes = rows || [];
                    this.seedAutoValues(this.mdAttributes);
                }
            })
            .catch(() => {
                if (this.selectedProductFamily === family) {
                    this.mdAttributes = [];
                }
            })
            .finally(() => {
                if (this.selectedProductFamily === family) {
                    this.isLoadingAttributes = false;
                }
            });
    }

    // Pre-fills a range slider and any attribute linked to a reference value (Autopopulate)
    // when the operator has not entered a value yet. Every value stays editable.
    seedAutoValues(rows) {
        (rows || []).forEach(a => {
            const field = a.fieldApiName;
            if (!field) return;
            const seed = a.valueSource === 'Autopopulate' ? a.referenceValue : null;
            if (seed !== null && seed !== undefined && seed !== '') {
                const cur = this.offerParams[field];
                if (cur === undefined || cur === '') {
                    this.offerParams = { ...this.offerParams, [field]: seed };
                }
            }
            // RANGE: seed the slider selection to the full reference range when the operator
            // hasn't set one yet, so an untouched range still saves and validates.
            if (a.type === 'Range') {
                const { minField, maxField } = this._rangeFieldNames(field);
                if (minField && (this.offerParams[minField] === undefined || this.offerParams[minField] === null)
                        && a.referenceValueMin !== undefined && a.referenceValueMin !== null) {
                    this.offerParams = { ...this.offerParams, [minField]: a.referenceValueMin };
                }
                if (maxField && (this.offerParams[maxField] === undefined || this.offerParams[maxField] === null)
                        && a.referenceValueMax !== undefined && a.referenceValueMax !== null) {
                    this.offerParams = { ...this.offerParams, [maxField]: a.referenceValueMax };
                }
            }
        });
    }

    handleProductSelectionChange(event) {
        this.selectedProductIds = event.detail.value;
    }

    handleParamChange(event) {
        const field = event.target.dataset.field;
        let value;
        if (event.target.type === 'checkbox') {
            value = event.target.checked;
        } else if (event.detail && event.detail.value !== undefined) {
            value = event.detail.value;
        } else {
            value = event.target.value;
        }
        this.offerParams = { ...this.offerParams, [field]: value };
        this.scheduleScoreRefresh();
    }

    // RANGE: the dual slider emits { min, max }; persist each bound to its dedicated
    // Offer_Version__c field (decision 2a). The slider itself hard-clamps to the
    // reference [min,max], so no extra bounds check is needed here.
    handleRangeChange(event) {
        const minField = event.target.dataset.minField;
        const maxField = event.target.dataset.maxField;
        const { min, max } = event.detail || {};
        const next = { ...this.offerParams };
        if (minField) next[minField] = min;
        if (maxField) next[maxField] = max;
        this.offerParams = next;
        this.scheduleScoreRefresh();
    }

    handleToggleOptionalParams() {
        this.showOptionalParams = !this.showOptionalParams;
    }

    prefillFromVersion(version) {
        if (!version) return;

        this.selectedProductFamily = version.Product_Family_Name__c || this.selectedProductFamily;
        this.isPromo = version.Is_Promo__c || false;
        this.validFrom = version.Valid_From__c || this.validFrom;
        this.validTo = version.Valid_To__c || this.validTo;
        this.ctaUrl    = version.CTA_URL__c    || '';
        this.ctaDurl   = version.CTA_DURL__c   || '';
        this.ctaIntent = version.CTA_Intent__c || '';
        this.ctaIntentSearch = this.ctaIntent;
        this.regUrl    = version.REG_URL__c    || '';
        this.loadIntentOptions();

        const junctionRows = version.Customer_Types__r || [];
        if (junctionRows.length > 0) {
            this.selectedCustomerTypes = junctionRows.map(j => j.Customer_Type__c);
        }

        const filled = {};
        VERSION_PARAM_FIELDS.forEach(field => {
            const val = version[field];
            if (val !== undefined && val !== null) {
                filled[field] = val;
            }
        });
        this.offerParams = filled;

        this.hydrateAdditionalParams(version.Additional_Parameters__c);
        this.scheduleScoreRefresh();
    }

    // Merge saved custom-attribute values (Additional_Parameters__c JSON) back into
    // offerParams so their editable inputs render with the stored value.
    hydrateAdditionalParams(raw) {
        if (!raw) return;
        try {
            const data = JSON.parse(raw);
            if (!Array.isArray(data)) return;
            const restored = { ...this.offerParams };
            data.forEach(item => {
                if (item && item.key !== undefined && item.value !== undefined) {
                    restored[String(item.key)] = item.value;
                }
            });
            this.offerParams = restored;
        } catch (e) {
            // ignore malformed JSON
        }
    }

    // Serialize values for custom attributes that have no dedicated Offer_Version__c
    // field into Additional_Parameters__c JSON: [{ key: fieldApiName, value }].
    serializeAdditionalParams() {
        const filled = this.unmappedParams
            .map(p => ({ key: p.field, value: this.offerParams[p.field] }))
            .filter(e => e.key && e.value !== undefined && e.value !== null && e.value !== '' && e.value !== false)
            .map(e => ({ key: String(e.key), value: String(e.value) }));
        return filled.length > 0 ? JSON.stringify(filled) : null;
    }

    autoSelectProducts() {
        const available = this.availableProductOptions;
        this.selectedProductIds = available.map(p => p.value);
    }

    // --- HANDLERS: Cancel & Save ---

    handleCancel() {
        this.dispatchEvent(new CustomEvent('wizardcancel'));
        if (this.hosted) return;

        if (this._recordId) {
            this[NavigationMixin.Navigate]({
                type: 'standard__recordPage',
                attributes: { recordId: this._recordId, objectApiName: 'Offer__c', actionName: 'view' }
            });
        } else {
            this[NavigationMixin.Navigate]({
                type: 'standard__objectPage',
                attributes: { objectApiName: 'Offer__c', actionName: 'list' },
                state: { filterName: 'Recent' }
            });
        }
    }

    handleContainerClick(event) {
        // Keep clicks inside the wizard from bubbling to the backdrop.
        event.stopPropagation();
    }

    handleBackdropClick() {
        this.handleCancel();
    }

    // Modify on a live (Active) version is a one-page edit: dates and links, then save and close.
    handleSaveActiveModify() {
        this.handleSave(false, true);
    }

    // Save writes the form as it is; it stays open on the early steps and closes from the summary.
    handleSaveInPlace() {
        this.handleSave(false, this.isLastStep);
    }

    handleSaveAndActivate() {
        this.handleSave(true, true);
    }

    saveSuccessMessage(isEditMode, activated) {
        if (this.wizardMode === 'edit') {
            if (activated) return 'Version saved and activated.';
            return 'Version saved.';
        }
        if (this.wizardMode === 'new-version') return activated ? 'New version created and activated.' : 'New version saved as draft.';
        if (this.wizardMode === 'clone')       return activated ? 'Clone created and activated.' : 'Clone saved as draft.';
        if (isEditMode)                        return activated ? 'Offer saved and activated.' : 'Offer saved.';
        return activated ? 'Offer created and activated.' : 'Offer saved as draft.';
    }

    validateForSave(activateImmediately) {
        if (activateImmediately === true) {
            const missing = this.missingForActivation();
            const propsOk = this.validateStep1();
            const offeringOk = this.validateOfferingStep();
            const attrsOk = this.validateAttributesStep();
            if (missing.length > 0) return `Complete these before activating: ${missing.join(', ')}.`;
            if (!propsOk) return 'Fix Locale, Offer Name, or validity dates before activating.';
            if (!offeringOk) return 'Complete Offering (customer type, product family, products) before activating.';
            if (!attrsOk) return 'Complete required Offer Attributes before activating.';
            return null;
        }
        if (!this.isDraftFlow) {
            if (!this.validateStep1()) return 'Please complete Offer Properties before saving.';
            if (!this.validateOfferingStep()) return 'Please complete Offering before saving.';
            if (!this.validateAttributesStep()) return 'Please complete Offer Attributes before saving.';
            return null;
        }
        if (this.validateDraft()) return null;
        return this.offerName ? 'Fix the validity dates before saving.' : 'Give the offer a name before saving.';
    }

    async handleSave(activateImmediately, closeAfter) {
        const problem = this.validateForSave(activateImmediately);
        if (problem) {
            this.dispatchEvent(new ShowToastEvent({
                title: 'Cannot save yet',
                message: problem,
                variant: 'error'
            }));
            return;
        }

        if (this.isActiveModifyMode && this._recordId && this.validTo && !this._activeOverlapConfirmed) {
            try {
                const overlap = await checkActiveValidToOverlap({
                    offerId: this._recordId,
                    newValidTo: this.validTo
                });
                if (overlap && overlap.hasOverlap) {
                    this.overlapMode = 'active-valid-to';
                    this.overlapScheduledName = overlap.scheduledName || 'the scheduled version';
                    this.overlapCurrentValidFrom = overlap.scheduledValidFrom || '';
                    this.overlapCurrentValidTo = overlap.scheduledValidTo || '';
                    this._pendingActivate = activateImmediately;
                    this._pendingCloseAfter = closeAfter;
                    this.showOverlapConfirm = true;
                    return;
                }
            } catch (e) {
                // non-blocking: the save still realigns the scheduled version
            }
        }
        this._activeOverlapConfirmed = false;

        // A version that will start later (a scheduled one being edited, or one being scheduled)
        // checks its dates against the rest of the offer before anything is written.
        // A version that will start later (a scheduled one being edited, or one being scheduled)
        // checks its dates before anything is written: another scheduled version in the way is
        // refused, and the active version being shortened needs a confirmation.
        const startsLater = this.validFrom && this.validFrom > this.todayDate;
        const schedulesDates = this.isVersionScheduledActivation || activateImmediately === true;
        if (this._recordId && this.validTo && startsLater && schedulesDates
                && !this.isActiveModifyMode && !this._datesOverlapConfirmed) {
            try {
                const clash = await checkVersionDates({
                    offerId: this._recordId,
                    versionId: this._sourceVersionId || this.currentVersionSfId || null,
                    newValidFrom: this.validFrom,
                    newValidTo: this.validTo
                });
                const conflict = this.datesConflictMessage(clash);
                if (conflict) {
                    this.showDatesConflict(conflict);
                    return;
                }
                if (clash && clash.hasActiveOverlap) {
                    this.overlapMode = 'save-dates';
                    this.overlapStartsLater = true;
                    this.overlapCurrentValidFrom = clash.activeValidFrom || '';
                    this.overlapCurrentValidTo = clash.activeValidTo || '';
                    this._pendingActivate = activateImmediately;
                    this._pendingCloseAfter = closeAfter;
                    this.showOverlapConfirm = true;
                    return;
                }
            } catch (e) {
                // non-blocking: the server refuses overlapping scheduled versions on save
            }
        }
        this._datesOverlapConfirmed = false;

        this.isLoading = true;
        let _step = 'init';
        try {
            _step = 'build-product-names';
            const sourceProductNames = this.allProducts
                .filter(p => this.selectedProductIds.includes(p.id))
                .map(p => p.name)
                .join(',');

            _step = 'build-offerdata';
            const isEditMode = !!this.recordId;
            const isVersionMode = this.wizardMode === 'new-version' || this.wizardMode === 'clone' || this.wizardMode === 'edit';

            // Identity fields (Name, CountryCode, Currency) are owned by the master Offer__c.
            // Only include them when creating a brand-new offer from scratch.
            const identityFields = isVersionMode || isEditMode
                ? {}
                : {
                    Name: this.generatedOfferName,
                    Country_Code__c: this.countryCode || null,
                    Currency_Code__c: this.countryCode === 'PL' ? 'PLN' : 'EUR'
                };

            const offerData = {
                ...identityFields,
                Product_Family_Name__c: this.selectedProductFamily || null,
                Source_Products__c: sourceProductNames || null,
                Customer_Type_Ids: [...this.selectedCustomerTypes],
                Is_Promo__c: this.isPromo,
                Valid_From__c: this.validFrom || null,
                Valid_To__c: this.validTo || null,
                CTA_URL__c:    this.ctaUrl    || null,
                CTA_DURL__c:   this.ctaDurl   || null,
                CTA_Intent__c: this.ctaIntent || null,
                REG_URL__c:    this.regUrl    || null,
                Additional_Parameters__c: this.serializeAdditionalParams(),
                ...this.offerParams
            };

            let offerId;
            let savedVersionSfId = null;
            let didActivate = false;

            if (this._recordId && !this.isIdentityReadOnly && this.generatedOfferName !== this.existingOfferName) {
                _step = 'updateMasterOffer';
                await updateMasterOffer({
                    offerId: this._recordId,
                    offerName: this.generatedOfferName,
                    countryCode: this.countryCode || null,
                    currencyCode: this.countryCode ? (this.countryCode === 'PL' ? 'PLN' : 'EUR') : null
                });
                this.existingOfferName = this.generatedOfferName;
            }

            if (this.wizardMode === 'edit' && this._sourceVersionId && (this.isLimitedEditMode || this.isActiveModifyMode)) {
                // Limited/active-modify edit: only dates + URLs overwritten in place, no new version
                _step = 'updateVersionDatesAndUrls';
                await updateVersionDatesAndUrls({
                    versionId: this._sourceVersionId,
                    validFrom:  this.validFrom  || null,
                    validTo:    this.validTo    || null,
                    ctaUrl:     this.ctaUrl     || null,
                    ctaDurl:    this.ctaDurl    || null,
                    ctaIntent:  this.ctaIntent  || null,
                    regUrl:     this.regUrl     || null
                });
                offerId = this.recordId;
                if (activateImmediately === true && this.isVersionReady) {
                    _step = 'activateVersion';
                    await activateVersion({ offerId, versionId: this._sourceVersionId });
                    didActivate = true;
                } else if (activateImmediately === true && this.isVersionScheduledActivation) {
                    throw new Error('This version is already scheduled for activation.');
                }
            } else if (this.wizardMode === 'edit' && this._sourceVersionId) {
                // Full edit: Draft version — all fields
                _step = 'updateVersion';
                await updateVersion({
                    versionId: this._sourceVersionId,
                    versionData: offerData
                });
                offerId = this.recordId;
                if (activateImmediately === true) {
                    _step = 'activateVersion';
                    await activateVersion({ offerId, versionId: this._sourceVersionId });
                    didActivate = true;
                }
            } else if (this.currentVersionSfId && !isVersionMode) {
                // Bug 3 fix: a prior in-place save already created a version this session —
                // update it instead of inserting another one, then apply any status transition.
                _step = 'updateVersion';
                await updateVersion({
                    versionId: this.currentVersionSfId,
                    versionData: offerData
                });
                offerId = this.recordId;
                if (activateImmediately === true) {
                    _step = 'activateVersion';
                    await activateVersion({ offerId, versionId: this.currentVersionSfId });
                    didActivate = true;
                }
            } else if (isVersionMode || isEditMode) {
                // Create a new version record on an existing offer
                _step = 'createNewVersion';
                savedVersionSfId = await createNewVersion({
                    offerId: this.recordId,
                    versionData: offerData,
                    activateImmediately: activateImmediately === true,
                    saveAsReady: false
                });
                offerId = this.recordId;
            } else {
                // Brand-new offer from scratch
                _step = 'saveNewOffer';
                offerId = await saveNewOffer({
                    offerData,
                    activateImmediately: activateImmediately === true,
                    saveAsReady: false
                });
                // AC-S3-009: saveNewOffer returns only the Offer__c Id, not the created
                // version. When the wizard stays open (in-place Save), capture the newly
                // created version's Id so subsequent saves update it in place instead of
                // inserting a duplicate version.
                if (!closeAfter) {
                    _step = 'capture-new-version';
                    const versions = await getOfferVersions({ offerId });
                    if (versions && versions.length > 0) {
                        savedVersionSfId = versions[0].Id;
                    }
                }
            }

            _step = 'dispatch-toast';
            this.dispatchEvent(new ShowToastEvent({
                title: 'Success',
                message: this.saveSuccessMessage(
                    isEditMode,
                    didActivate || (activateImmediately === true && this.wizardMode !== 'edit')
                ),
                variant: 'success'
            }));

            _step = 'dispatch-wizardsaved';
            this.dispatchEvent(new CustomEvent('wizardsaved', { detail: { offerId, closeAfter } }));

            if (closeAfter) {
                if (!this.hosted) {
                    _step = 'navigate';
                    this[NavigationMixin.Navigate]({
                        type: 'standard__recordPage',
                        attributes: { recordId: offerId, objectApiName: 'Offer__c', actionName: 'view' }
                    });
                }
                return;
            }

            _step = 'post-save-state';
            if (!isEditMode) {
                this._recordId = offerId;
                this.existingOfferName = this.generatedOfferName;
            }
            // Bug 3 fix: after a createNewVersion in-place save, lock subsequent saves
            // to update that version rather than creating yet another one.
            if (savedVersionSfId && !closeAfter) {
                this.currentVersionSfId = savedVersionSfId;
                this.currentVersionStatus = 'Draft';
            }
        } catch (error) {
            const bodyMsg    = error?.body?.message;
            const outputErrs = error?.body?.output?.errors?.map(e => e.message).join('; ');
            const fieldErrs  = (() => {
                try {
                    const fe = error?.body?.output?.fieldErrors;
                    if (!fe) return null;
                    return Object.entries(fe)
                        .flatMap(([field, errs]) => errs.map(e => `${field}: ${e.message}`))
                        .join('; ');
                } catch(e2) { return null; }
            })();
            const jsMsg      = error?.message;
            const strErr     = typeof error === 'string' ? error : null;
            const rawJson    = (() => { try { return JSON.stringify(error); } catch(e2) { return '(not serialisable)'; } })();

            const msg = bodyMsg || outputErrs || fieldErrs || jsMsg || strErr
                || `Unknown error at step [${_step}] — raw: ${rawJson}`;

            this.dispatchEvent(new ShowToastEvent({
                title: `Error at: ${_step}`,
                message: msg,
                variant: 'error',
                mode: 'sticky'
            }));
        } finally {
            this.isLoading = false;
        }
    }
}
