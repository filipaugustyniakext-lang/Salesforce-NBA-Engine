import { LightningElement, api, track, wire } from 'lwc';
import getProductFamilies from '@salesforce/apex/CopyCockpitController.getProductFamilies';
import getActiveOffersByFamily from '@salesforce/apex/CopyCockpitController.getActiveOffersByFamily';
import getPlaceholders from '@salesforce/apex/CopyCockpitController.getPlaceholders';
import getProductFamilyForOffer from '@salesforce/apex/CopyCockpitController.getProductFamilyForOffer';
import getStemVariantInfo from '@salesforce/apex/CopyCockpitController.getStemVariantInfo';
import getMarketingLocales from '@salesforce/apex/CopyCockpitController.getMarketingLocales';
import getBusinessTemplates from '@salesforce/apex/CopyCockpitController.getBusinessTemplates';
import getSelectableTemplates from '@salesforce/apex/ChannelTemplateController.getSelectableTemplates';
import getSalesforceLocales from '@salesforce/apex/SalesforceLocaleController.getSalesforceLocales';
import {
    placeholdersForFamily,
    keepAvailablePlaceholders,
    removedPlaceholderNames,
    placeholderScopeHint
} from 'c/copyPlaceholderRules';
import { buildLocaleLabelMap, copyLocaleToken, localeDisplay } from 'c/salesforceLocaleUtils';
import {
    channelPrefixForType,
    composeFullNameFromLocale,
    composeStemFromLocale,
    nextAvailableVariant,
    parseLocale
} from 'c/copyMessageNaming';

const SUBTYPE_OPTIONS = {
    Push: [
        { value: 'standard', label: 'Standard', icon: 'utility:notification', description: 'Single-image push message' },
        { value: 'carousel', label: 'Carousel', icon: 'utility:carousel',     description: 'Multi-card swipeable push' },
    ],
};

function placeholderIdsOf(settingsJson) {
    try {
        const ids = JSON.parse(settingsJson || '{}')?.placeholderIds;
        return Array.isArray(ids) ? ids.filter(Boolean) : [];
    } catch (e) {
        return [];
    }
}

export default class CopyCockpitAddModal extends LightningElement {

    @api channelName = '';
    @api channelType = '';

    /** 'create' for a new message, 'edit' for the settings of an existing master message. */
    @api mode = 'create';
    @api saving = false;

    /** Edit mode: true when a variant is Live, the template cannot be changed until it is set to Inactive. */
    @api templateChangeLocked = false;
    @api errorMessage = '';

    /**
     * Edit mode only: { messageName, channelPrefix, localeToken, messageNamePart,
     * productFamilyId, productFamilyName, offerId, offerName, sourceTemplateId, businessTemplateId,
     * placeholderIds }.
     */
    @api
    get initialState() { return this._initialState; }
    set initialState(value) {
        this._initialState = value || null;
        if (this.isEdit && this._initialState && !this._editInitialised) {
            this._applyInitialState();
        }
    }

    @track localeToken = '';
    @track messageName = '';

    @track version  = 1;
    @track language = 'PL';

    @track productFamilyId   = null;
    @track productFamilyName = null;

    @track offers          = [];
    @track isLoadingOffers = false;
    @track offerId         = '';

    @track selectedPlaceholders = [];
    @track removedPlaceholders = [];

    @track selectedSubtype = null;
    @track sourceTemplateId = '';

    @track creationMethod = 'master';
    @track businessTemplateId = '';
    @track _businessTemplates = [];
    @track _businessTemplatesLoading = false;

    @track isSaving         = false;
    _editOfferName          = '';
    _placeholdersTouched    = false;
    @track variantError     = '';
    @track variantSuggested = false;
    @track isExistingMaster = false;
    @track nameLocked       = true;

    _initialState = null;
    _editInitialised = false;

    _takenVariants    = [];
    _variantCheckStem = '';

    @wire(getProductFamilies)
    _wiredFamilies;

    @wire(getPlaceholders)
    _wiredPlaceholders;

    _wiredLocales;
    _localeLabels = new Map();

    @wire(getSalesforceLocales)
    wiredSalesforceLocales({ data }) {
        if (data) {
            this._localeLabels = buildLocaleLabelMap(data);
        }
    }

    @wire(getMarketingLocales)
    wiredLocales(result) {
        this._wiredLocales = result;
        if (result.data && !this.localeToken && !this.isExistingMaster && !this.isEdit) {
            const preferred = result.data.find(row => row.Is_Default__c === true);
            if (preferred) {
                this.localeToken = copyLocaleToken(preferred.Name);
                const parsed = parseLocale(this.localeToken);
                if (parsed.language) {
                    this.language = parsed.language;
                }
                this._onNamePartChanged();
            }
        }
    }

    @track _selectableTemplates = [];
    @track _selectableTemplatesLoading = false;

    get isEdit() { return this.mode === 'edit'; }

    get isBusy() { return this.isSaving || !!this.saving; }

    get modalTitle() {
        if (this.isEdit) return 'Message settings';
        const label = (this.channelName || this.channelType || 'Channel').trim();
        return `New ${label} Message`;
    }

    get modalSubtitle() { return this.isEdit ? (this._initialState?.messageName || '') : ''; }

    get headerIcon() { return this.isEdit ? 'utility:settings' : 'utility:add'; }

    get requiredMark() { return !this.isEdit; }

    get channelPrefix() {
        if (this.isEdit && this._initialState?.channelPrefix) return this._initialState.channelPrefix;
        return channelPrefixForType(this.channelType);
    }

    get nameLockIcon() { return this.nameLocked ? 'utility:lock' : 'utility:unlock'; }

    get nameLockTitle() {
        return this.nameLocked
            ? 'Unlock to edit message name and locale'
            : 'Lock message name and locale';
    }

    get displayedError() { return this.errorMessage || ''; }

    get versionDisplay() {
        if (this.isEdit) return 'All';
        return this.version != null ? String(this.version) : '';
    }

    get nameStem() {
        return composeStemFromLocale(this.channelPrefix, this.localeToken, this.messageName);
    }

    get composedName() {
        return composeFullNameFromLocale(
            this.channelPrefix, this.localeToken, this.messageName, this.version
        );
    }

    get localeOptions() {
        const options = (this._wiredLocales?.data || []).map(row => {
            const base = localeDisplay(row.Name, this._localeLabels);
            return {
                value: copyLocaleToken(row.Name),
                label: row.Is_Default__c ? `${base} (default)` : base
            };
        });
        const current = this.localeToken;
        if (this.isEdit && current && this._wiredLocales?.data && !options.some(o => o.value === current)) {
            return [{ value: current, label: current }, ...options];
        }
        return options;
    }

    get localesLoading() {
        return !this._wiredLocales?.data && !this._wiredLocales?.error;
    }

    get hasLocaleOptions() {
        return this.localeOptions.length > 0;
    }

    get templateOptions() {
        return (this._selectableTemplates || []).map(template => ({
            value: template.id,
            label: template.packageLabel ? `${template.name} (${template.packageLabel})` : template.name
        }));
    }


    // ── creation method: master template or Business Template ───────────────

    get creationMethodOptions() {
        return [
            { label: 'From Master Template', value: 'master' },
            { label: 'From Business Template', value: 'business' },
        ];
    }

    get isBusinessMethod() { return this.creationMethod === 'business'; }

    get showMethodChoice() { return true; }
    get isTemplateLocked() { return this.isEdit && this.templateChangeLocked === true; }
    get templateLockedHint() { return 'A Live message cannot change its template. Set it to Inactive first.'; }
    get showMasterTemplateTiles() { return !this.isBusinessMethod; }

    get masterTemplateTiles() {
        return (this._selectableTemplates || []).map(template => ({
            value: template.id,
            label: template.name,
            icon: 'utility:layout',
            description: template.description || template.packageLabel || '',
            tileClass: `add-modal-tile${this.sourceTemplateId === template.id ? ' add-modal-tile_selected' : ''}${this.isTemplateLocked ? ' add-modal-tile_disabled' : ''}`,
        }));
    }

    get businessTemplateTiles() {
        return this._businessTemplates.map(t => ({
            value: t.Id,
            label: t.MessageName__c || t.Name,
            icon: 'utility:template',
            description: [t.Source_Template__r?.Name, t.Product_Family__r?.Name].filter(Boolean).join(' · '),
            tileClass: `add-modal-tile${this.businessTemplateId === t.Id ? ' add-modal-tile_selected' : ''}${this.isTemplateLocked ? ' add-modal-tile_disabled' : ''}`,
        }));
    }
    get hasBusinessTemplates() { return this._businessTemplates.length > 0; }
    get showNoBusinessTemplates() {
        return this.isBusinessMethod && !this._businessTemplatesLoading && !this.hasBusinessTemplates;
    }
    get businessTemplateValidationMsg() {
        return this.isBusinessMethod && !this.businessTemplateId ? 'Please select a Business Template.' : '';
    }

    _loadBusinessTemplates() {
        if (!this.channelType) return;
        this._businessTemplatesLoading = true;
        getBusinessTemplates({ channelType: this.channelType })
            .then(rows => { this._businessTemplates = rows || []; })
            .catch(() => { this._businessTemplates = []; })
            .finally(() => { this._businessTemplatesLoading = false; });
    }

    /** Loaded when the dialog opens. A wire cannot call this method: it is not cacheable, so the list stayed empty. */
    _loadSelectableTemplates() {
        const channelName = this.channelName;
        const channelType = this.channelType;
        if (!channelName && !channelType) {
            this._selectableTemplates = [];
            this._selectableTemplatesLoading = false;
            return;
        }
        this._selectableTemplatesLoading = true;
        getSelectableTemplates({ channelName, channelType })
            .then(rows => { this._selectableTemplates = rows || []; })
            .catch(() => { this._selectableTemplates = []; })
            .finally(() => { this._selectableTemplatesLoading = false; });
    }

    handleCreationMethodChange(e) {
        if (this.isTemplateLocked) return;
        this.creationMethod = e.detail?.value || 'master';
    }

    handleSelectBusinessTemplate(e) {
        if (this.isTemplateLocked) return;
        const id = e.currentTarget.dataset.value;
        const template = this._businessTemplates.find(t => t.Id === id);
        if (!template) return;
        this.businessTemplateId = id;
        this.sourceTemplateId = template.Source_Template__c || '';
        if (this.isEdit) return;
        if (!this.productFamilyId && template.Product_Family__c) {
            this.handleFamilyChange({ detail: { value: template.Product_Family__c } });
        }
        if (this.isBannerChannel && this.selectedPlaceholders.length === 0) {
            const stored = placeholderIdsOf(template.Message_Settings_JSON__c);
            if (stored.length) {
                this.selectedPlaceholders = stored;
                this._pruneUnavailablePlaceholders();
            }
        }
    }

    get hasTemplateOptions() {
        return this.templateOptions.length > 0;
    }

    get showMissingTemplateTiles() {
        return this.showMasterTemplateTiles && !this.templatesLoading && !this.hasTemplateOptions;
    }

    get templatesLoading() {
        return this._selectableTemplatesLoading;
    }

    get familyOptions() {
        if (!this._wiredFamilies.data) return [];
        const options = this._wiredFamilies.data.map(f => ({ value: f.Id, label: f.Name }));
        if (this.productFamilyId && this.productFamilyName && !options.some(f => f.value === this.productFamilyId)) {
            return [{ value: this.productFamilyId, label: this.productFamilyName }, ...options];
        }
        return options;
    }

    get isFamiliesLoading() {
        return !this._wiredFamilies.data && !this._wiredFamilies.error;
    }

    get offerOptions() { return this.offers; }

    get showOfferSection() { return !!this.productFamilyId; }

    get isBannerChannel() { return this.channelType === 'Banner'; }

    /** Banner placeholders are chosen when a message is created and can be changed from its settings. */
    get showPlaceholders() { return this.isBannerChannel; }

    /** Generic placeholders plus the ones tied to the selected product family. */
    get placeholderOptions() {
        if (!this._wiredPlaceholders.data) return [];
        return placeholdersForFamily(this._wiredPlaceholders.data, this.productFamilyId)
            .map(p => ({ value: p.Id, label: p.Name }));
    }

    get placeholderScopeHint() {
        return placeholderScopeHint(this.productFamilyName, this.removedPlaceholders);
    }

    get placeholderMissing() {
        return this.showPlaceholders && !this.isEdit && this.selectedPlaceholders.length === 0;
    }

    get subtypeOptions() {
        return SUBTYPE_OPTIONS[this.channelType] || [];
    }

    get hasSubtypeOptions() { return this.subtypeOptions.length > 0; }

    /** Push has its own format choice next to the creation method. */
    get showMessageTypeSection() {
        return this.hasSubtypeOptions && !this.isEdit && !this.isBusinessMethod;
    }

    get subtypeLabel() { return 'Push Format'; }

    get subtypeTiles() {
        return this.subtypeOptions.map(o => ({
            ...o,
            tileClass: `add-modal-tile${this.selectedSubtype === o.value ? ' add-modal-tile_selected' : ''}`,
        }));
    }

    get subtypeRequired() { return this.hasSubtypeOptions && !this.isEdit && !this.isBusinessMethod; }

    get subtypeValidationMsg() {
        return this.subtypeRequired && !this.selectedSubtype ? 'Please select a push format.' : '';
    }

    get creationMethodValidationMsg() {
        if (this.isBusinessMethod) return this.businessTemplateValidationMsg;
        return !this.isEdit && !this.sourceTemplateId ? 'Please select a master template.' : '';
    }

    get hasDuplicateVariant() { return !this.isEdit && !!this.variantError; }
    get versionError()        { return this.variantError; }

    get variantHint() {
        if (this.isEdit) {
            return 'These settings apply to every variant of this message.';
        }
        if (this.isExistingMaster) {
            return `Existing master found — creating Variant ${this.version}.`;
        }
        return 'New message — Variant 1.';
    }

    get isLocaleLocked() {
        return this.isEdit ? this.nameLocked : this.isExistingMaster;
    }

    get isNameLocked() { return this.isEdit && this.nameLocked; }

    get localeHelp() {
        if (this.isEdit) {
            return 'Locale and message name apply to every variant via the shared master reference.';
        }
        if (this.isExistingMaster) {
            return 'Locked to the existing master locale. Change it from the master row.';
        }
        if (!this.hasLocaleOptions && !this.localesLoading) {
            return 'Add locales under Marketing Dictionary → Locales.';
        }
        return 'Country and language combination (e.g. pl-PL).';
    }

    get canSave() {
        if (this.isEdit) {
            if (this.isBusinessMethod && !this.businessTemplateId) return false;
            return !this.nameLocked ? this._hasEditableName : true;
        }
        if (!(this.localeToken || '').trim())  return false;
        if (!(this.messageName || '').trim())  return false;
        if (!this.version || this.version < 1) return false;
        if (this.isBusinessMethod ? !this.businessTemplateId : !this.sourceTemplateId) return false;
        if (!this.productFamilyId)             return false;
        if (this.hasDuplicateVariant)          return false;
        if (this.subtypeRequired && !this.selectedSubtype) return false;
        if (this.placeholderMissing)           return false;
        return true;
    }

    get _hasEditableName() {
        return !!(this.localeToken || '').trim() && !!(this.messageName || '').trim();
    }

    get saveDisabled()        { return !this.canSave || this.isBusy; }
    get saveAndEditDisabled() { return !this.canSave || this.isBusy; }

    connectedCallback() {
        if (this.isEdit && this._initialState && !this._editInitialised) {
            this._applyInitialState();
        }
        this._loadBusinessTemplates();
        this._loadSelectableTemplates();
    }

    _applyInitialState() {
        const s = this._initialState;
        this._editInitialised = true;
        this.localeToken       = s.localeToken || '';
        this.messageName       = s.messageNamePart || '';
        this.productFamilyId   = s.productFamilyId || null;
        this.productFamilyName = s.productFamilyName || null;
        this.offerId           = s.offerId || '';
        this.sourceTemplateId  = s.sourceTemplateId || '';
        this.businessTemplateId = s.businessTemplateId || '';
        this.creationMethod    = this.businessTemplateId ? 'business' : 'master';
        this.selectedSubtype   = null;
        this.selectedPlaceholders = Array.isArray(s.placeholderIds) ? [...s.placeholderIds] : [];
        this._placeholdersTouched = false;
        this.nameLocked        = true;
        this._editOfferName    = s.offerName || '';
        const parsed = parseLocale(this.localeToken);
        if (parsed.language) this.language = parsed.language;

        if (this.productFamilyName) {
            this._loadOffers(this.productFamilyName);
        } else if (this.offerId) {
            getProductFamilyForOffer({ offerId: this.offerId })
                .then(family => {
                    if (!family) return;
                    this.productFamilyId   = family.Id;
                    this.productFamilyName = family.Name;
                    this._loadOffers(family.Name);
                })
                .catch(() => {});
        }
    }

    handleToggleNameLock() {
        this.nameLocked = !this.nameLocked;
        this.dispatchEvent(new CustomEvent('namingchange'));
    }

    handleLocaleChange(e) {
        this.localeToken = e.detail?.value || e.target?.value || '';
        const parsed = parseLocale(this.localeToken);
        if (parsed.language) {
            this.language = parsed.language;
        }
        this._onNamePartChanged();
    }

    handleMessageNameChange(e) {
        this.messageName = e.target.value;
        this._onNamePartChanged();
    }

    handleFamilyChange(e) {
        const familyId = e.detail?.value || e.target?.value || '';
        const familyOption = (this.familyOptions || []).find(f => f.value === familyId);
        this.productFamilyId   = familyId || null;
        this.productFamilyName = familyOption?.label || null;
        this.offerId           = '';
        this._editOfferName    = '';
        this.offers            = [];
        this._pruneUnavailablePlaceholders();
        if (this.productFamilyName) {
            this._loadOffers(this.productFamilyName);
        }
    }

    handleOfferChange(e) { this.offerId = e.detail?.value || e.target?.value || ''; }

    handlePlaceholderChange(e) {
        this._placeholdersTouched = true;
        this.selectedPlaceholders = e.detail.value;
        this.removedPlaceholders = [];
    }

    /** A different product family can make some selected placeholders unavailable; drop them and say which. */
    _pruneUnavailablePlaceholders() {
        const all = this._wiredPlaceholders.data || [];
        const available = placeholdersForFamily(all, this.productFamilyId);
        this.removedPlaceholders = removedPlaceholderNames(this.selectedPlaceholders, available, all);
        if (this.removedPlaceholders.length) {
            this._placeholdersTouched = true;
        }
        this.selectedPlaceholders = keepAvailablePlaceholders(this.selectedPlaceholders, available);
    }

    handleSelectSubtype(e) {
        this.selectedSubtype = e.currentTarget.dataset.value;
    }

    handleSelectMasterTemplate(e) {
        if (this.isTemplateLocked) return;
        this.sourceTemplateId = e.currentTarget.dataset.value || '';
    }

    handleCancel() {
        this.dispatchEvent(new CustomEvent('close'));
    }

    handleSaveDraft() {
        if (!this.canSave) return;
        this._dispatchSave('draft');
    }

    handleSaveAndEdit() {
        if (!this.canSave) return;
        this._dispatchSave('edit');
    }

    @api resetSaving() { this.isSaving = false; }

    _onNamePartChanged() {
        this.dispatchEvent(new CustomEvent('namingchange'));
        if (this.isEdit) return;
        this.variantError     = '';
        this.variantSuggested = false;
        this.isExistingMaster = false;
        this._variantCheckStem = '';
        this._checkNameVariants();
    }

    _loadOffers(familyName) {
        this.isLoadingOffers = true;
        this.offers = [];
        getActiveOffersByFamily({ familyName })
            .then(result => {
                let options = (result || []).map(o => ({ value: o.Id, label: o.Name }));
                if (this.isEdit && this.offerId && this._editOfferName && !options.some(o => o.value === this.offerId)) {
                    options = [{ value: this.offerId, label: this._editOfferName }, ...options];
                }
                this.offers          = options;
                this.isLoadingOffers = false;
            })
            .catch(() => { this.isLoadingOffers = false; });
    }

    _checkNameVariants() {
        const stem = this.nameStem;
        if (!stem || stem === this._variantCheckStem) return;
        this._variantCheckStem = stem;

        getStemVariantInfo({ nameStem: stem, channelType: this.channelType })
            .then(info => {
                if (this._variantCheckStem !== this.nameStem) return;
                const variants = info?.variants || [];
                this._takenVariants = variants;
                if (variants.length > 0) {
                    const next = nextAvailableVariant(variants);
                    this.version          = next;
                    this.isExistingMaster = true;
                    this.variantSuggested = true;
                    this.variantError     = '';
                    if (info.language) this.language = info.language;
                } else {
                    this.version          = 1;
                    this.isExistingMaster = false;
                    this.variantSuggested = false;
                    this.variantError     = '';
                }
            })
            .catch(() => {});
    }

    handleSaveSettings() {
        if (!this.canSave || this.isBusy) return;
        const detail = {
            mode:              'edit',
            nameEdited:        !this.nameLocked,
            localeToken:       (this.localeToken || '').trim(),
            messageNamePart:   (this.messageName || '').trim(),
            productFamilyId:   this.productFamilyId || null,
            productFamilyName: this.productFamilyName || null,
            offerId:           this.offerId || null,
            sourceTemplateId:  this.sourceTemplateId || null,
            businessTemplateId: this.isBusinessMethod ? this.businessTemplateId || null : null,
        };
        if (this.isBannerChannel && this._placeholdersTouched) {
            const available = placeholdersForFamily(this._wiredPlaceholders.data || [], this.productFamilyId);
            detail.placeholderIds = keepAvailablePlaceholders(this.selectedPlaceholders, available);
        }
        this.dispatchEvent(new CustomEvent('save', { detail }));
    }

    _dispatchSave(action) {
        this.isSaving = true;
        const fullName = this.composedName;
        const loc = parseLocale(this.localeToken);
        const selectedTemplate = (this._selectableTemplates || []).find(template => template.id === this.sourceTemplateId);
        this.dispatchEvent(new CustomEvent('save', {
            detail: {
                messageName:       fullName,
                nameStem:          this.nameStem,
                countryCode:       loc.countryCode,
                locale:            this.localeToken.trim(),
                messageNamePart:   (this.messageName || '').trim(),
                channelPrefix:     this.channelPrefix,
                version:           Number(this.version),
                language:          this.language,
                offerId:           this.offerId || null,
                productFamilyId:   this.productFamilyId || null,
                productFamilyName: this.productFamilyName || null,
                placeholders:      this.isBannerChannel ? [...this.selectedPlaceholders] : [],
                channelName:       this.channelName,
                channelType:       this.channelType,
                sourceTemplateId:  this.sourceTemplateId,
                businessTemplateId: this.isBusinessMethod ? this.businessTemplateId : null,
                messageSubtype:    this.isBusinessMethod
                    ? null
                    : (this.hasSubtypeOptions ? this.selectedSubtype : (selectedTemplate?.name || null)),
                action,
            },
        }));
    }
}