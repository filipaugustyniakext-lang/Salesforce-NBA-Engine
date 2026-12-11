import { LightningElement, track, wire } from 'lwc';
import { ShowToastEvent } from 'lightning/platformShowToastEvent';
import { refreshApex } from '@salesforce/apex';
import getChannelRecords from '@salesforce/apex/MarketingDictionaryManagerController.getChannelRecords';
import getPersonRecords from '@salesforce/apex/MarketingDictionaryManagerController.getPersonRecords';
import saveChannelRecord from '@salesforce/apex/MarketingDictionaryManagerController.saveChannelRecord';
import toggleChannelActive from '@salesforce/apex/MarketingDictionaryManagerController.toggleChannelActive';
import deleteDictionaryRecord from '@salesforce/apex/MarketingDictionaryManagerController.deleteDictionaryRecord';
import saveCooldownRecord from '@salesforce/apex/MarketingDictionaryManagerController.saveCooldownRecord';
import deleteCooldownRecord from '@salesforce/apex/MarketingDictionaryManagerController.deleteCooldownRecord';
import getIndividualRelatedDmos from '@salesforce/apex/MarketingDictionaryManagerController.getIndividualRelatedDmos';
import saveChannelConsent from '@salesforce/apex/MarketingDictionaryManagerController.saveChannelConsent';
import deleteChannelConsent from '@salesforce/apex/MarketingDictionaryManagerController.deleteChannelConsent';
import previewConsentSql from '@salesforce/apex/PersonFilterCountController.previewConsentSql';
import countConsentDefinition from '@salesforce/apex/PersonFilterCountController.countConsentDefinition';
import { INDIVIDUAL_DMO_API_NAME } from 'c/marketingDictionaryDmoFilterModel';
import saveBlackoutDayRule from '@salesforce/apex/MarketingDictionaryManagerController.saveBlackoutDayRule';
import deleteBlackoutDayRule from '@salesforce/apex/MarketingDictionaryManagerController.deleteBlackoutDayRule';
import { confirmDictionaryRenameIfNeeded } from 'c/marketingDictionaryRenamePrompt';
import {
    runDictionaryDeleteWithDependencyCheck,
    isDependencyBlockedMessage,
    fetchDictionaryDeleteReport,
    reportHasDependencies
} from 'c/marketingDictionaryDeleteHelper';
import saveIntentTarget from '@salesforce/apex/MarketingDictionaryManagerController.saveIntentTarget';
import deleteIntentTarget from '@salesforce/apex/MarketingDictionaryManagerController.deleteIntentTarget';
import saveBannerIntent from '@salesforce/apex/MarketingDictionaryManagerController.saveBannerIntent';
import saveBannerIntentsBulk from '@salesforce/apex/MarketingDictionaryManagerController.saveBannerIntentsBulk';
import deleteBannerIntent from '@salesforce/apex/MarketingDictionaryManagerController.deleteBannerIntent';
import {
    persistChannelSelection,
    resolveChannelId,
    resolveChannelSubTab,
    getVisibleChannelRecords,
    getChannelDisplayName,
    getCommunicationBadges,
    isBannerChannel
} from 'c/marketingDictionaryState';
const VALID_ICON = /^[a-zA-Z0-9_]+:[a-zA-Z0-9_]+$/;
const WEEK_DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

let _key = 0;
const newKey = () => String(++_key);
const newITRow = (i) => ({ key: newKey(), name: '', label: `Target ${i}` });
const newIntentRow = () => ({ key: newKey(), intentValue: '', intentTargetId: '' });

const EMPTY_CHANNEL = () => ({
    Name: '',
    Channel_Icon__c: '',
    Main_Channel__c: false,
    Use_Templates__c: false,
    Is_Active__c: true,
    Communication_Inbound__c: false,
    Communication_Outbound__c: false
});

const EMPTY_COOLDOWN = () => ({ Audience_Type_Dict__c: '', Cooldown_Days__c: null, Channel__c: null });
const EMPTY_CONSENT = () => ({
    Id: null,
    Channel__c: null,
    Audience_Type_Dict__c: '',
    Individual_Filter_JSON__c: '',
    Related_DMO__c: '',
    Related_Join_JSON__c: '',
    Related_Filter_JSON__c: '',
    Cached_Count__c: null
});
const CONSENT_PREVIEW_DELAY_MS = 400;
const EMPTY_DAY_RULE = (day, channelId) => ({
    Day_Of_Week__c: day || '',
    Channel__c: channelId || null,
    Is_Fully_Blocked__c: false,
    Blocked_From_Hour__c: 22,
    Blocked_To_Hour__c: 8
});

// Per-channel UI state (not part of wire data)
const defaultChState = () => ({
    activeTab: 'cooldown',
    intentSearch: '',
    intentSortCol: 'Name',
    intentSortAsc: true
});

export default class MarketingDictionaryChannelTab extends LightningElement {
    @track isChannelModalOpen = false;
    @track isCooldownModalOpen = false;
    @track isConsentModalOpen = false;
    @track isDayRuleModalOpen = false;
    @track isIntentTargetModalOpen = false;
    @track isIntentModalOpen = false;
    @track isDeleteModalOpen = false;
    @track dependencyReport = null;
    @track editChannel = EMPTY_CHANNEL();
    _channelOriginalName = '';
    _channelOriginalActive = true;
    @track editCooldown = EMPTY_COOLDOWN();
    @track editConsent = EMPTY_CONSENT();
    @track _relatedDmoCatalog = [];
    @track isLoadingRelatedDmos = false;
    @track relatedDmoError = '';
    @track consentSqlPreview = '';
    @track consentSqlError = '';
    @track isCountingConsent = false;
    @track consentCountResult = null;
    @track consentCountError = '';
    _relatedDmosLoaded = false;
    _individualFilterError = '';
    _relatedFilterError = '';
    _consentPreviewTimer;
    _consentPreviewToken = 0;
    @track editDayRule = EMPTY_DAY_RULE();
    @track intentTargetRows = [newITRow(1)];
    @track intentRows = [newIntentRow()];
    @track _intentPasteText = '';
    @track _intentPasteTargetId = '';
    @track isSaving = false;
    @track _chState = {}; // keyed by channel Id
    @track _showTabScrollPrev = false;
    @track _showTabScrollNext = false;

    _wiredResult;
    _tabNavScrollEl;
    _rawChannels = [];
    isLoading = true;
    _activeChannelId = null;
    _activeBannerChannelId = null;
    // 'add' | 'editAll'
    _intentMode = 'add';
    _pendingDeleteId = null;
    _pendingDeleteName = '';
    _pendingDeleteType = '';

    @track _audienceTypeRecords = [];

    @wire(getPersonRecords)
    wiredPersonRecords({ data }) {
        if (data) this._audienceTypeRecords = data.filter(r => r.Dictionary_Sub_Type__c === 'Audience Type');
    }

    @wire(getChannelRecords)
    wiredChannels(result) {
        this._wiredResult = result;
        this.isLoading = false;
        if (result.data) {
            this._rawChannels = result.data;
            // Seed state for any new channel ids
            result.data.forEach(ch => {
                if (!this._chState[ch.Id]) {
                    this._chState = { ...this._chState, [ch.Id]: defaultChState() };
                }
            });
            const visibleChannels = getVisibleChannelRecords(result.data);
            const restoredSubTab = resolveChannelSubTab();
            const resolvedChannelId = resolveChannelId(visibleChannels);
            const activeStillVisible = visibleChannels.some(c => c.Id === this._activeChannelId);
            if (!this._activeChannelId || !activeStillVisible) {
                this._activeChannelId = resolvedChannelId;
            }
            if (this._activeChannelId && this._chState[this._activeChannelId]) {
                this._chState = {
                    ...this._chState,
                    [this._activeChannelId]: {
                        ...this._chState[this._activeChannelId],
                        activeTab: restoredSubTab
                    }
                };
                persistChannelSelection(this._activeChannelId, restoredSubTab);
            }
        } else if (result.error) {
            this._showToast('Error', result.error.body?.message || 'Failed to load channels', 'error');
        }
    }

    // ── Derived channels with per-card computed props ──────────────────

    get channels() {
        return getVisibleChannelRecords(this._rawChannels).map(ch => {
            const state = this._chState[ch.Id] || defaultChState();
            const displayName = getChannelDisplayName(ch);
            const commBadges = getCommunicationBadges(ch);
            const intents = ch.Channel_Banner_Intents__r || [];
            const filteredIntents = this._filterAndSortIntents(intents, state).map(intent => ({
                ...intent,
                intentTargetName: intent.Intent_Target__r?.Name || '—'
            }));
            const isActive = ch.Id === this._activeChannelId;
            const cooldownRows = this._buildCooldownRows(ch);
            const consentRows = this._buildConsentRows(ch);
            const weekDays = this._buildWeekDays(ch.Blackout_Day_Rules__r || [], ch.Id);
            const activeTab = this._resolveVisibleSubTab(ch, state.activeTab);
            const tabMenuItems = this._buildTabMenuItems(ch, activeTab, displayName);
            const settingsTabs = this._buildSettingsTabs(ch, activeTab, displayName);
            return {
                ...ch,
                displayName,
                commBadges,
                mainChannelBadge: ch.Main_Channel__c ? 'Main' : null,
                tabMenuItems,
                settingsTabs,
                Is_Active__c: ch.Is_Active__c !== false,
                cooldownRows,
                consentRows,
                weekDays,
                isBanner: isBannerChannel(ch),
                templatesTabLabel: `${displayName} Templates`,
                statusLabel: ch.Is_Active__c === false ? 'Inactive' : 'Active',
                statusClass: ch.Is_Active__c === false
                    ? 'slds-badge channel-status channel-status_inactive'
                    : 'slds-badge channel-status channel-status_active',
                sidebarClass: `ch-sidebar__item${isActive ? ' ch-sidebar__item_active' : ''}${ch.Is_Active__c === false ? ' ch-sidebar__item_inactive' : ''}`,
                activeTab,
                intentSearch: state.intentSearch,
                filteredIntents: filteredIntents.length ? filteredIntents : null,
                intentCountLabel: this._intentCountLabel(filteredIntents.length, intents.length, state.intentSearch),
                intentSortIconValue: this._intentSortIcon(state, 'Name'),
                intentSortIconTarget: this._intentSortIcon(state, 'Intent_Target__r.Name')
            };
        });
    }

    _buildCooldownRows(ch) {
        const byAudience = new Map();
        (ch.Channel_Cooldowns__r || []).forEach(cd => {
            if (cd.Audience_Type_Dict__c) {
                byAudience.set(cd.Audience_Type_Dict__c, cd);
            }
        });
        return this._audienceTypeRecords.map(at => {
            const cd = byAudience.get(at.Id);
            const isDefined = !!cd;
            return {
                key: at.Id,
                audienceTypeId: at.Id,
                audienceName: at.Name,
                channelId: ch.Id,
                cooldownId: cd?.Id || null,
                isDefined,
                summaryBadgeLabel: isDefined ? `${cd.Cooldown_Days__c} days` : 'Not Defined',
                summaryBadgeClass: isDefined
                    ? 'slds-badge slds-theme_success'
                    : 'slds-badge slds-badge_lightest'
            };
        });
    }

    _buildConsentRows(ch) {
        const byAudience = new Map();
        (ch.Channel_Consents__r || []).forEach(cc => {
            if (cc.Audience_Type_Dict__c) {
                byAudience.set(cc.Audience_Type_Dict__c, cc);
            }
        });
        return this._audienceTypeRecords.map(at => {
            const cc = byAudience.get(at.Id);
            const isDefined = !!cc;
            const formattedCount = cc && cc.Cached_Count__c !== null && cc.Cached_Count__c !== undefined
                ? new Intl.NumberFormat().format(cc.Cached_Count__c)
                : null;
            const summaryBadgeLabel = isDefined
                ? (formattedCount !== null ? `Definition Valid · ${formattedCount}` : 'Definition Valid')
                : 'Not Defined';
            return {
                key: at.Id,
                audienceTypeId: at.Id,
                audienceName: at.Name,
                channelId: ch.Id,
                consentId: cc?.Id || null,
                relatedDmo: cc?.Related_DMO__c || null,
                isDefined,
                summaryBadgeLabel,
                summaryBadgeClass: isDefined
                    ? 'slds-badge slds-theme_success'
                    : 'slds-badge slds-badge_lightest'
            };
        });
    }

    _getUsedConsentAudienceIdsForChannel(channelId, excludeConsentId = null) {
        const ch = this._rawChannels.find(c => c.Id === channelId);
        const used = new Set();
        (ch?.Channel_Consents__r || []).forEach(cc => {
            if (excludeConsentId && cc.Id === excludeConsentId) {
                return;
            }
            if (cc.Audience_Type_Dict__c) {
                used.add(cc.Audience_Type_Dict__c);
            }
        });
        return used;
    }

    _getUsedAudienceIdsForChannel(channelId, excludeCooldownId = null) {
        const ch = this._rawChannels.find(c => c.Id === channelId);
        const used = new Set();
        (ch?.Channel_Cooldowns__r || []).forEach(cd => {
            if (excludeCooldownId && cd.Id === excludeCooldownId) {
                return;
            }
            if (cd.Audience_Type_Dict__c) {
                used.add(cd.Audience_Type_Dict__c);
            }
        });
        return used;
    }

    _channelUsesTemplates(ch) {
        return ch?.Use_Templates__c === true;
    }

    _resolveVisibleSubTab(ch, requested) {
        const allowed = new Set(this._buildSettingsTabs(ch, requested).map(tab => tab.value));
        return allowed.has(requested) ? requested : 'cooldown';
    }

    _settingsTabDefinitions(ch, displayName) {
        const label = displayName || getChannelDisplayName(ch);
        const tabs = [
            { value: 'cooldown', label: 'Cooldown Rules', iconName: 'utility:waits' },
            { value: 'consents', label: 'Consents', iconName: 'utility:record_consent' },
            { value: 'weekly', label: 'Weekly Restrictions', iconName: 'utility:restriction_policy' }
        ];
        if (this._channelUsesTemplates(ch)) {
            tabs.push({ value: 'templates', label: `${label} Templates`, iconName: 'utility:insert_template' });
        }
        return tabs;
    }

    _buildSettingsTabs(ch, activeTab, displayName) {
        const tabs = this._settingsTabDefinitions(ch, displayName);
        return tabs.map(tab => ({
            ...tab,
            navClass: `ch-tab-nav__btn${tab.value === activeTab ? ' ch-tab-nav__btn_active' : ''}`
        }));
    }

    _buildTabMenuItems(ch, activeTab, displayName) {
        return this._buildSettingsTabs(ch, activeTab, displayName).map(item => ({
            value: item.value,
            label: item.label,
            checked: item.value === activeTab
        }));
    }

    _buildWeekDays(rules, channelId) {
        const rulesMap = {};
        (rules || []).forEach(r => { rulesMap[r.Day_Of_Week__c] = r; });
        return WEEK_DAYS.map(day => {
            const rule = rulesMap[day] || null;
            const isWeekend = day === 'Saturday' || day === 'Sunday';
            let cardClass = 'bo-day-card';
            if (rule && rule.Is_Fully_Blocked__c) cardClass += ' bo-day-card_blocked';
            else if (rule) cardClass += ' bo-day-card_partial';
            else if (isWeekend) cardClass += ' bo-day-card_weekend';
            return { name: day, rule, cardClass, isWeekend, channelId };
        });
    }

    _filterAndSortIntents(intents, state) {
        let list = [...intents];
        const q = (state.intentSearch || '').toLowerCase().trim();
        if (q) {
            list = list.filter(i =>
                (i.Name || '').toLowerCase().includes(q) ||
                (i.Intent_Target__r?.Name || '').toLowerCase().includes(q)
            );
        }
        const col = state.intentSortCol;
        const asc = state.intentSortAsc ? 1 : -1;
        list.sort((a, b) => {
            const av = col === 'Intent_Target__r.Name'
                ? (a.Intent_Target__r?.Name || '').toLowerCase()
                : (a[col] || '').toLowerCase();
            const bv = col === 'Intent_Target__r.Name'
                ? (b.Intent_Target__r?.Name || '').toLowerCase()
                : (b[col] || '').toLowerCase();
            if (av < bv) return -1 * asc;
            if (av > bv) return 1 * asc;
            return 0;
        });
        return list;
    }

    _intentCountLabel(shown, total, search) {
        if (search && shown < total) return `Showing ${shown} of ${total} intents matching "${search}"`;
        return `${total} intent${total !== 1 ? 's' : ''}`;
    }

    _intentSortIcon(state, col) {
        if (state.intentSortCol !== col) return 'utility:arrowdown';
        return state.intentSortAsc ? 'utility:arrowup' : 'utility:arrowdown';
    }

    _updateChState(channelId, patch) {
        const current = this._chState[channelId] || defaultChState();
        this._chState = { ...this._chState, [channelId]: { ...current, ...patch } };
        if (patch.activeTab && channelId === this._activeChannelId) {
            persistChannelSelection(channelId, patch.activeTab);
        }
    }

    get isChannelTabCooldown() {
        return this.activeChannel?.activeTab === 'cooldown';
    }
    get isChannelTabConsents() {
        return this.activeChannel?.activeTab === 'consents';
    }
    get isChannelTabWeekly() {
        return this.activeChannel?.activeTab === 'weekly';
    }
    get isChannelTabTemplates() {
        return this.activeChannel?.activeTab === 'templates';
    }

    disconnectedCallback() {
        clearTimeout(this._consentPreviewTimer);
    }
    get showTabScrollPrev() {
        return this._showTabScrollPrev;
    }
    get showTabScrollNext() {
        return this._showTabScrollNext;
    }

    renderedCallback() {
        const scrollEl = this.template.querySelector('.ch-tab-nav__scroll');
        if (scrollEl !== this._tabNavScrollEl) {
            this._tabNavScrollEl = scrollEl;
        }
        if (scrollEl) {
            this._updateTabNavOverflow();
        }
    }

    _updateTabNavOverflow() {
        const el = this._tabNavScrollEl;
        if (!el) {
            this._showTabScrollPrev = false;
            this._showTabScrollNext = false;
            return;
        }
        const { scrollLeft, scrollWidth, clientWidth } = el;
        const overflow = scrollWidth > clientWidth + 2;
        this._showTabScrollPrev = overflow && scrollLeft > 2;
        this._showTabScrollNext = overflow && scrollLeft + clientWidth < scrollWidth - 2;
    }

    get activeChannel() {
        if (!this._activeChannelId) return null;
        return this.channels.find(ch => ch.Id === this._activeChannelId) || null;
    }

    handleSelectChannel(event) {
        this._activeChannelId = event.currentTarget.dataset.id;
        const subTab = this._chState[this._activeChannelId]?.activeTab || resolveChannelSubTab();
        persistChannelSelection(this._activeChannelId, subTab);
    }

    get channelCount() { return getVisibleChannelRecords(this._rawChannels).length; }
    get hasChannels() { return !this.isLoading && this.channelCount > 0; }
    get isEmpty() { return !this.isLoading && this.channelCount === 0; }
    get emptyChannelsMessage() {
        return this.isEmpty
            ? 'No channels defined yet. Use + to create a channel.'
            : 'Select a channel from the list.';
    }
    get channelModalTitle() { return this.editChannel.Id ? 'Edit Channel' : 'New Channel'; }
    get cooldownModalTitle() { return this.editCooldown.Id ? 'Edit Cooldown Rule' : 'Define Cooldown Rule'; }
    get cooldownModalAudienceName() {
        const id = this.editCooldown?.Audience_Type_Dict__c;
        const match = this._audienceTypeRecords.find(r => r.Id === id);
        return match?.Name || '—';
    }
    get individualDmoApiName() { return INDIVIDUAL_DMO_API_NAME; }
    get consentModalTitle() { return this.editConsent.Id ? 'Edit Consent Definition' : 'Define Consent Definition'; }
    get consentModalAudienceName() {
        const id = this.editConsent?.Audience_Type_Dict__c;
        const match = this._audienceTypeRecords.find(r => r.Id === id);
        return match?.Name || '—';
    }
    get hasSelectedRelatedDmo() { return !!this.editConsent.Related_DMO__c; }
    get relatedDmoOptions() {
        const opts = this._relatedDmoCatalog.map(item => ({ label: item.label, value: item.value }));
        const current = this.editConsent?.Related_DMO__c;
        if (current && !opts.some(o => o.value === current)) {
            opts.unshift({ label: current, value: current });
        }
        return [{ label: '— None —', value: '' }, ...opts];
    }
    get hasRelatedDmoError() { return !!this.relatedDmoError; }
    get consentValidationMessage() {
        return this._individualFilterError || this._relatedFilterError || this.consentSqlError || '';
    }
    get hasConsentValidationError() { return !!this.consentValidationMessage; }
    get hasConsentSqlPreview() { return !!this.consentSqlPreview; }
    get hasConsentFilters() {
        return !!(this.editConsent.Individual_Filter_JSON__c || this.editConsent.Related_Filter_JSON__c);
    }
    get canTestConsent() {
        return this.hasConsentFilters && !this.hasConsentValidationError && !this.isCountingConsent && !this.isSaving;
    }
    get testConsentDisabled() { return !this.canTestConsent; }
    get hasConsentCountResult() { return this.consentCountResult !== null; }
    get consentCountText() {
        if (this.consentCountResult === null) return '';
        return `${new Intl.NumberFormat().format(this.consentCountResult)} unified individuals match`;
    }
    get hasConsentCountError() { return !!this.consentCountError; }
    get saveConsentDisabled() {
        return this.isSaving || this.isCountingConsent || this.hasConsentValidationError;
    }
    get hasAudienceTypes() {
        return this._audienceTypeRecords.length > 0;
    }
    get dayRuleModalTitle() { return `Restrictions for ${this.editDayRule.Day_Of_Week__c || '—'}`; }
    get showDayRuleHourRange() { return !this.editDayRule.Is_Fully_Blocked__c; }
    get pendingDeleteName() { return this._pendingDeleteName; }
    get deleteModalTitle() {
        if (this._pendingDeleteType === 'cooldown') {
            return `Clear cooldown for ${this._pendingDeleteName}?`;
        }
        if (this._pendingDeleteType === 'consent') {
            return `Clear consent for ${this._pendingDeleteName}?`;
        }
        return `Delete ${this._pendingDeleteName}?`;
    }
    get deleteConfirmLabel() {
        return this._pendingDeleteType === 'cooldown' || this._pendingDeleteType === 'consent'
            ? 'Clear Definition'
            : 'Delete';
    }
    get deleteModalMessage() {
        if (this._pendingDeleteType === 'channel') return `Permanently delete the channel "${this._pendingDeleteName}" and all its rules, templates, attached template files, and placeholders?`;
        if (this._pendingDeleteType === 'cooldown') {
            return `Clear the cooldown definition for "${this._pendingDeleteName}"? The Audience Type row will stay as Not Defined.`;
        }
        if (this._pendingDeleteType === 'consent') {
            return `Clear the consent definition for "${this._pendingDeleteName}"? The Audience Type row will stay as Not Defined.`;
        }
        if (this._pendingDeleteType === 'dayRule') return `Remove the weekly restriction ${this._pendingDeleteName}?`;
        if (this._pendingDeleteType === 'intentTarget') return `Delete intent target "${this._pendingDeleteName}"? Intents mapped to it will lose their target link.`;
        if (this._pendingDeleteType === 'intent') return `Delete intent "${this._pendingDeleteName}"?`;
        return `Delete "${this._pendingDeleteName}"?`;
    }
    get iconPreviewName() {
        const v = this.editChannel.Channel_Icon__c?.trim();
        return v && VALID_ICON.test(v) ? v : null;
    }
    get intentTargetSaveLabel() {
        const n = this.intentTargetRows.filter(r => r.name.trim()).length;
        return n > 1 ? `Save ${n}` : 'Save';
    }
    get isSingleIntentTargetRow() { return this.intentTargetRows.length === 1; }

    get activeIntentTargetOptions() {
        const ch = this._rawChannels.find(c => c.Id === this._activeBannerChannelId);
        if (!ch?.Channel_Banner_Intent_Targets__r?.length) return [];
        const opts = ch.Channel_Banner_Intent_Targets__r.map(it => ({ label: it.Name, value: it.Id }));
        return [{ label: '— None —', value: '' }, ...opts];
    }

    get isAddIntentMode() { return this._intentMode === 'add'; }
    get isEditAllIntentMode() { return this._intentMode === 'editAll'; }
    get intentModalTitle() { return this._intentMode === 'editAll' ? 'Edit All Intents' : 'Add Banner Intents'; }
    get isSingleIntentRow() { return this.intentRows.length === 1; }
    get intentSaveLabel() {
        if (this._intentMode === 'add') {
            const lines = (this._intentPasteText || '').split('\n').filter(l => l.trim()).length;
            return lines > 1 ? `Save ${lines}` : 'Save';
        }
        const n = this.intentRows.filter(r => r.intentValue.trim()).length;
        return n > 1 ? `Save ${n}` : 'Save';
    }
    get intentPasteText() { return this._intentPasteText || ''; }
    get intentPasteTargetId() { return this._intentPasteTargetId || ''; }

    // ── Tab handler ──────────────────────────────────────────────────────

    handleSettingsTabClick(event) {
        const tabValue = event.currentTarget.dataset.value;
        const channelId = this.activeChannel?.Id;
        if (channelId && tabValue) {
            this._updateChState(channelId, { activeTab: tabValue });
            // eslint-disable-next-line @lwc/lwc/no-async-operation
            requestAnimationFrame(() => this._updateTabNavOverflow());
        }
    }

    handleTabNavScroll() {
        this._updateTabNavOverflow();
    }

    handleTabNavScrollPrev() {
        this._tabNavScrollEl?.scrollBy({ left: -140, behavior: 'smooth' });
    }

    handleTabNavScrollNext() {
        this._tabNavScrollEl?.scrollBy({ left: 140, behavior: 'smooth' });
    }

    handleTabMenuSelect(event) {
        const tabValue = event.detail.value;
        const channelId = this.activeChannel?.Id;
        if (channelId && tabValue) {
            this._updateChState(channelId, { activeTab: tabValue });
            // eslint-disable-next-line @lwc/lwc/no-async-operation
            requestAnimationFrame(() => this._updateTabNavOverflow());
        }
    }

    handleIntentSort(event) {
        const channelId = event.currentTarget.dataset.channelid;
        const col = event.currentTarget.dataset.col;
        const state = this._chState[channelId] || defaultChState();
        const intentSortAsc = state.intentSortCol === col ? !state.intentSortAsc : true;
        this._updateChState(channelId, { intentSortCol: col, intentSortAsc });
    }

    handleIntentSearch(event) {
        const channelId = event.currentTarget.dataset.channelid;
        this._updateChState(channelId, { intentSearch: event.detail.value });
    }

    // ── Channel handlers ─────────────────────────────────────────────────

    handleNewChannel() {
        this.editChannel = EMPTY_CHANNEL();
        this._channelOriginalName = '';
        this._channelOriginalActive = true;
        this.isChannelModalOpen = true;
    }

    handleEditChannel(event) {
        const found = this._rawChannels.find(c => c.Id === event.currentTarget.dataset.id);
        this.editChannel = found ? { ...found } : EMPTY_CHANNEL();
        this._channelOriginalName = this.editChannel.Name || '';
        this._channelOriginalActive = this.editChannel.Is_Active__c !== false;
        this.isChannelModalOpen = true;
    }

    handleChannelFieldChange(event) {
        const field = event.currentTarget.dataset.field;
        if (!field) return;
        const inputType = event.target?.type;
        const isCheckedField = inputType === 'checkbox' || inputType === 'toggle';
        const value = isCheckedField ? event.detail.checked : event.detail.value;
        this.editChannel = { ...this.editChannel, [field]: value };
    }

    async handleSaveChannel() {
        if (!this.editChannel.Name?.trim()) { this._showToast('Validation', 'Channel Name is required', 'error'); return; }
        const icon = this.editChannel.Channel_Icon__c?.trim();
        if (icon && !VALID_ICON.test(icon)) { this._showToast('Validation', 'Icon must be category:name format', 'error'); return; }
        this.isSaving = true;
        try {
            const proceed = await confirmDictionaryRenameIfNeeded(
                this.editChannel.Id,
                this._channelOriginalName,
                this.editChannel.Name
            );
            if (!proceed) {
                this.isSaving = false;
                return;
            }
            const nextActive = this.editChannel.Is_Active__c !== false;
            const activeChanged = nextActive !== this._channelOriginalActive;
            const savedId = await saveChannelRecord({ record: this.editChannel });
            const channelId = this.editChannel.Id || savedId;
            if (channelId && activeChanged) {
                await toggleChannelActive({ channelId, isActive: nextActive });
                this.dispatchEvent(new CustomEvent('channelactivechange', {
                    detail: { channelId, isActive: nextActive },
                    bubbles: true,
                    composed: true
                }));
            }
            this._showToast('Success', 'Channel saved', 'success');
            this.isChannelModalOpen = false;
            await refreshApex(this._wiredResult);
        } catch (e) { this._showToast('Error', e.body?.message || e.message, 'error'); }
        finally { this.isSaving = false; }
    }

    handleDeleteChannel(event) {
        this._pendingDeleteId = event.currentTarget.dataset.id;
        this._pendingDeleteName = event.currentTarget.dataset.name || 'this channel';
        this._pendingDeleteType = 'channel';
        this.isDeleteModalOpen = true;
    }

    handleCloseChannelModal() { this.isChannelModalOpen = false; }

    // ── Cooldown handlers ────────────────────────────────────────────────

    handleEditCooldown(event) {
        const channelId = event.currentTarget.dataset.channelid;
        const audienceTypeId = event.currentTarget.dataset.audienceid;
        const cooldownId = event.currentTarget.dataset.coolid || null;
        const ch = this._rawChannels.find(c => c.Id === channelId);
        const found = cooldownId
            ? ch?.Channel_Cooldowns__r?.find(cd => cd.Id === cooldownId)
            : null;
        this.editCooldown = found
            ? {
                Id: found.Id,
                Channel__c: channelId,
                Audience_Type_Dict__c: found.Audience_Type_Dict__c,
                Cooldown_Days__c: found.Cooldown_Days__c
            }
            : {
                ...EMPTY_COOLDOWN(),
                Channel__c: channelId,
                Audience_Type_Dict__c: audienceTypeId
            };
        this.isCooldownModalOpen = true;
    }

    handleGoToAudienceTypes() {
        this.dispatchEvent(new CustomEvent('navigatetoperson', {
            detail: { subTab: 'audienceType' },
            bubbles: true,
            composed: true
        }));
    }

    handleCooldownFieldChange(event) {
        const field = event.currentTarget.dataset.field;
        const value = field === 'Cooldown_Days__c' ? Number(event.detail.value) : event.detail.value;
        this.editCooldown = { ...this.editCooldown, [field]: value };
    }

    async handleSaveCooldown() {
        if (!this.editCooldown.Audience_Type_Dict__c) { this._showToast('Validation', 'Audience Type is required', 'error'); return; }
        if (this.editCooldown.Cooldown_Days__c === null || this.editCooldown.Cooldown_Days__c < 0) { this._showToast('Validation', 'Cooldown Days must be 0 or more', 'error'); return; }
        const used = this._getUsedAudienceIdsForChannel(
            this.editCooldown.Channel__c,
            this.editCooldown.Id || null
        );
        if (used.has(this.editCooldown.Audience_Type_Dict__c)) {
            this._showToast('Validation', 'This channel already has a cooldown rule for that audience type.', 'error');
            return;
        }
        this.isSaving = true;
        try {
            await saveCooldownRecord({ cooldownJson: JSON.stringify(this.editCooldown) });
            this._showToast('Success', 'Cooldown rule saved', 'success');
            this.isCooldownModalOpen = false;
            await refreshApex(this._wiredResult);
        } catch (e) { this._showToast('Error', e.body?.message || e.message, 'error'); }
        finally { this.isSaving = false; }
    }

    handleDeleteCooldown(event) {
        this._pendingDeleteId = event.currentTarget.dataset.coolid;
        this._pendingDeleteName = event.currentTarget.dataset.audience || 'this rule';
        this._pendingDeleteType = 'cooldown';
        this.isDeleteModalOpen = true;
    }

    handleCloseCooldownModal() { this.isCooldownModalOpen = false; }

    // ── Consent handlers ─────────────────────────────────────────────────

    handleEditConsent(event) {
        const channelId = event.currentTarget.dataset.channelid;
        const audienceTypeId = event.currentTarget.dataset.audienceid;
        const consentId = event.currentTarget.dataset.consentid || null;
        const ch = this._rawChannels.find(c => c.Id === channelId);
        const found = consentId
            ? ch?.Channel_Consents__r?.find(cc => cc.Id === consentId)
            : null;
        this.editConsent = found
            ? {
                Id: found.Id,
                Channel__c: channelId,
                Audience_Type_Dict__c: found.Audience_Type_Dict__c,
                Individual_Filter_JSON__c: found.Individual_Filter_JSON__c || '',
                Related_DMO__c: found.Related_DMO__c || '',
                Related_Join_JSON__c: found.Related_Join_JSON__c || '',
                Related_Filter_JSON__c: found.Related_Filter_JSON__c || '',
                Cached_Count__c: found.Cached_Count__c ?? null
            }
            : {
                ...EMPTY_CONSENT(),
                Channel__c: channelId,
                Audience_Type_Dict__c: audienceTypeId
            };
        this._individualFilterError = '';
        this._relatedFilterError = '';
        this.consentSqlPreview = '';
        this.consentSqlError = '';
        this.consentCountResult = null;
        this.consentCountError = '';
        this.isConsentModalOpen = true;
        if (!this._relatedDmosLoaded) {
            this._loadRelatedDmos();
        }
        this._scheduleConsentPreview();
    }

    async _loadRelatedDmos() {
        this.isLoadingRelatedDmos = true;
        this.relatedDmoError = '';
        try {
            const rows = await getIndividualRelatedDmos();
            this._relatedDmoCatalog = rows || [];
            this._relatedDmosLoaded = true;
        } catch (e) {
            this._relatedDmoCatalog = [];
            this.relatedDmoError = e.body?.message || e.message || 'Could not load related DMOs for Individual.';
        } finally {
            this.isLoadingRelatedDmos = false;
        }
    }

    handleConsentIndividualFilterChange(event) {
        const nextJson = event.detail?.value || '';
        this.editConsent = { ...this.editConsent, Individual_Filter_JSON__c: nextJson };
        this.consentCountResult = null;
        this.consentCountError = '';
        this._scheduleConsentPreview();
    }

    handleConsentIndividualFilterValidity(event) {
        this._individualFilterError = event.detail?.error || '';
        if (!this._individualFilterError) {
            this._scheduleConsentPreview();
        } else {
            clearTimeout(this._consentPreviewTimer);
            this.consentSqlPreview = '';
        }
    }

    handleConsentRelatedDmoChange(event) {
        const nextDmo = event.detail?.value || '';
        if (nextDmo === this.editConsent.Related_DMO__c) return;
        const match = this._relatedDmoCatalog.find(item => item.value === nextDmo);
        const joinJson = match
            ? JSON.stringify({
                fromEntity: match.fromEntity,
                toEntity: match.toEntity,
                fromAttribute: match.fromAttribute,
                toAttribute: match.toAttribute,
                cardinality: match.cardinality
            })
            : '';
        this.editConsent = {
            ...this.editConsent,
            Related_DMO__c: nextDmo,
            Related_Join_JSON__c: joinJson,
            Related_Filter_JSON__c: ''
        };
        this._relatedFilterError = '';
        this.consentCountResult = null;
        this.consentCountError = '';
        this._scheduleConsentPreview();
    }

    handleConsentRelatedFilterChange(event) {
        const nextJson = event.detail?.value || '';
        this.editConsent = { ...this.editConsent, Related_Filter_JSON__c: nextJson };
        this.consentCountResult = null;
        this.consentCountError = '';
        this._scheduleConsentPreview();
    }

    handleConsentRelatedFilterValidity(event) {
        this._relatedFilterError = event.detail?.error || '';
        if (!this._relatedFilterError) {
            this._scheduleConsentPreview();
        } else {
            clearTimeout(this._consentPreviewTimer);
            this.consentSqlPreview = '';
        }
    }

    _consentQueryParams() {
        return {
            individualFilterJson: this.editConsent.Individual_Filter_JSON__c || null,
            relatedDmo: this.editConsent.Related_DMO__c || null,
            relatedJoinJson: this.editConsent.Related_Join_JSON__c || null,
            relatedFilterJson: this.editConsent.Related_Filter_JSON__c || null
        };
    }

    _scheduleConsentPreview() {
        clearTimeout(this._consentPreviewTimer);
        this.consentSqlPreview = '';
        this.consentSqlError = '';
        if (!this.hasConsentFilters || this._individualFilterError || this._relatedFilterError) {
            return;
        }
        const token = ++this._consentPreviewToken;
        const params = this._consentQueryParams();
        // eslint-disable-next-line @lwc/lwc/no-async-operation
        this._consentPreviewTimer = setTimeout(() => {
            previewConsentSql(params)
                .then(sql => {
                    if (token !== this._consentPreviewToken) return;
                    this.consentSqlPreview = sql;
                    this.consentSqlError = '';
                })
                .catch(e => {
                    if (token !== this._consentPreviewToken) return;
                    this.consentSqlPreview = '';
                    this.consentSqlError = e.body?.message || e.message || 'The consent definition is not valid.';
                });
        }, CONSENT_PREVIEW_DELAY_MS);
    }

    async handleTestConsentCount() {
        if (!this.canTestConsent) return;
        this.isCountingConsent = true;
        this.consentCountResult = null;
        this.consentCountError = '';
        try {
            const count = await countConsentDefinition(this._consentQueryParams());
            this.consentCountResult = count;
        } catch (e) {
            this.consentCountError = e.body?.message || e.message || 'The consent count failed.';
        } finally {
            this.isCountingConsent = false;
        }
    }

    async handleSaveConsent() {
        if (!this.editConsent.Audience_Type_Dict__c) {
            this._showToast('Validation', 'Audience Type is required', 'error');
            return;
        }
        if (!this.hasConsentFilters) {
            this._showToast('Validation', 'Add at least one filter condition on Individual or a related DMO.', 'error');
            return;
        }
        if (this.hasConsentValidationError) {
            this._showToast('Validation', this.consentValidationMessage, 'error');
            return;
        }
        const used = this._getUsedConsentAudienceIdsForChannel(
            this.editConsent.Channel__c,
            this.editConsent.Id || null
        );
        if (used.has(this.editConsent.Audience_Type_Dict__c)) {
            this._showToast('Validation', 'This channel already has a consent definition for that audience type.', 'error');
            return;
        }
        this.isSaving = true;
        try {
            const count = await countConsentDefinition(this._consentQueryParams());
            const payload = {
                ...(this.editConsent.Id ? { Id: this.editConsent.Id } : {}),
                Channel__c: this.editConsent.Channel__c,
                Audience_Type_Dict__c: this.editConsent.Audience_Type_Dict__c,
                Individual_Filter_JSON__c: this.editConsent.Individual_Filter_JSON__c || null,
                Related_DMO__c: this.editConsent.Related_DMO__c || null,
                Related_Join_JSON__c: this.editConsent.Related_Join_JSON__c || null,
                Related_Filter_JSON__c: this.editConsent.Related_Filter_JSON__c || null,
                Cached_Count__c: count
            };
            await saveChannelConsent({ consentJson: JSON.stringify(payload) });
            this._showToast('Success', 'Consent definition saved', 'success');
            this.isConsentModalOpen = false;
            clearTimeout(this._consentPreviewTimer);
            await refreshApex(this._wiredResult);
        } catch (e) {
            this._showToast('Error', e.body?.message || e.message || 'Failed to save consent definition', 'error');
        } finally {
            this.isSaving = false;
        }
    }

    handleDeleteConsent(event) {
        this._pendingDeleteId = event.currentTarget.dataset.consentid;
        this._pendingDeleteName = event.currentTarget.dataset.audience || 'this definition';
        this._pendingDeleteType = 'consent';
        this.isDeleteModalOpen = true;
    }

    handleCloseConsentModal() {
        clearTimeout(this._consentPreviewTimer);
        this.isConsentModalOpen = false;
    }

    // ── Weekly Restriction handlers ──────────────────────────────────────

    handleNewDayRule(event) {
        const day = event.currentTarget.dataset.day;
        const channelId = event.currentTarget.dataset.channelid;
        this.editDayRule = EMPTY_DAY_RULE(day, channelId);
        this.isDayRuleModalOpen = true;
    }

    handleEditDayRule(event) {
        const day = event.currentTarget.dataset.day;
        const channelId = event.currentTarget.dataset.channelid;
        const ch = this._rawChannels.find(c => c.Id === channelId);
        const rule = (ch?.Blackout_Day_Rules__r || []).find(r => r.Day_Of_Week__c === day);
        if (rule) {
            this.editDayRule = {
                Id: rule.Id,
                Channel__c: channelId,
                Day_Of_Week__c: rule.Day_Of_Week__c,
                Is_Fully_Blocked__c: !!rule.Is_Fully_Blocked__c,
                Blocked_From_Hour__c: rule.Blocked_From_Hour__c,
                Blocked_To_Hour__c: rule.Blocked_To_Hour__c
            };
            this.isDayRuleModalOpen = true;
        }
    }

    handleDayRuleFieldChange(event) {
        const field = event.target.dataset.field;
        this.editDayRule = { ...this.editDayRule, [field]: Number(event.target.value) };
    }

    handleDayRuleCheckboxChange(event) {
        const field = event.target.dataset.field;
        this.editDayRule = { ...this.editDayRule, [field]: event.target.checked };
    }

    handleCloseDayRuleModal() { this.isDayRuleModalOpen = false; }

    async handleSaveDayRule() {
        const r = this.editDayRule;
        if (!r.Channel__c || !r.Day_Of_Week__c) {
            this._showToast('Validation', 'Channel and day are required.', 'error');
            return;
        }
        if (!r.Is_Fully_Blocked__c) {
            const from = Number(r.Blocked_From_Hour__c);
            const to = Number(r.Blocked_To_Hour__c);
            if (Number.isNaN(from) || Number.isNaN(to) || from < 0 || from > 23 || to < 0 || to > 23) {
                this._showToast('Validation', 'Hours must be between 0 and 23.', 'warning');
                return;
            }
        }
        this.isSaving = true;
        try {
            await saveBlackoutDayRule({ record: this.editDayRule });
            this._showToast('Success', `Rule for ${r.Day_Of_Week__c} saved.`, 'success');
            this.isDayRuleModalOpen = false;
            await refreshApex(this._wiredResult);
        } catch (e) {
            this._showToast('Error', e.body?.message || e.message, 'error');
        } finally {
            this.isSaving = false;
        }
    }

    handleDeleteDayRule(event) {
        this._pendingDeleteId = event.currentTarget.dataset.id;
        this._pendingDeleteName = `for ${event.currentTarget.dataset.day}`;
        this._pendingDeleteType = 'dayRule';
        this.isDeleteModalOpen = true;
    }

    // ── Shared delete ────────────────────────────────────────────────────

    handleCancelDelete() {
        this._pendingDeleteId = null; this._pendingDeleteName = ''; this._pendingDeleteType = '';
        this.isDeleteModalOpen = false;
    }

    async handleConfirmDelete() {
        const id = this._pendingDeleteId;
        const type = this._pendingDeleteType;
        this.isDeleteModalOpen = false;
        this._pendingDeleteId = null; this._pendingDeleteName = ''; this._pendingDeleteType = '';
        try {
            if (type === 'channel') {
                const deleted = await runDictionaryDeleteWithDependencyCheck({
                    recordId: id,
                    deleteFn: () => deleteDictionaryRecord({ recordId: id }),
                    onBlocked: (report) => { this.dependencyReport = report; }
                });
                if (!deleted) {
                    return;
                }
                this._showToast('Success', 'Channel deleted', 'success');
            } else if (type === 'cooldown') {
                await deleteCooldownRecord({ cooldownId: id });
                this._showToast('Success', 'Cooldown rule deleted', 'success');
            } else if (type === 'consent') {
                await deleteChannelConsent({ consentId: id });
                this._showToast('Success', 'Consent definition cleared', 'success');
            } else if (type === 'dayRule') {
                await deleteBlackoutDayRule({ recordId: id });
                this._showToast('Success', 'Weekly restriction removed', 'success');
            } else if (type === 'intentTarget') {
                await deleteIntentTarget({ recordId: id });
                this._showToast('Success', 'Intent target deleted', 'success');
            } else if (type === 'intent') {
                await deleteBannerIntent({ recordId: id });
                this._showToast('Success', 'Intent deleted', 'success');
            }
            await refreshApex(this._wiredResult);
        } catch (e) {
            const message = e.body?.message || e.message || 'Delete failed.';
            if (type === 'channel' && isDependencyBlockedMessage(message) && id) {
                const report = await fetchDictionaryDeleteReport(id);
                if (reportHasDependencies(report)) {
                    this.dependencyReport = report;
                    return;
                }
            }
            this._showToast('Error', message, 'error');
        }
    }

    handleCloseDependencyDialog() {
        this.dependencyReport = null;
    }

    get isDependencyDialogOpen() {
        return reportHasDependencies(this.dependencyReport);
    }

    // ── Intent Target handlers ───────────────────────────────────────────────

    handleNewIntentTarget(event) {
        this._activeBannerChannelId = event.currentTarget.dataset.channelid;
        this.intentTargetRows = [newITRow(1)];
        this.isIntentTargetModalOpen = true;
    }

    handleIntentTargetRowChange(event) {
        const key = event.currentTarget.dataset.key;
        this.intentTargetRows = this.intentTargetRows.map(r => r.key === key ? { ...r, name: event.detail.value } : r);
    }

    handleAddIntentTargetRow() {
        this.intentTargetRows = [...this.intentTargetRows, newITRow(this.intentTargetRows.length + 1)];
    }

    handleRemoveIntentTargetRow(event) {
        const key = event.currentTarget.dataset.key;
        if (this.intentTargetRows.length === 1) return;
        this.intentTargetRows = this.intentTargetRows.filter(r => r.key !== key).map((r, i) => ({ ...r, label: `Target ${i + 1}` }));
    }

    async handleSaveIntentTargets() {
        const filled = this.intentTargetRows.filter(r => r.name.trim());
        if (!filled.length) { this._showToast('Validation', 'Enter at least one intent target name', 'error'); return; }
        this.isSaving = true;
        try {
            for (const row of filled) {
                await saveIntentTarget({ intentTargetJson: JSON.stringify({ Name: row.name.trim(), Channel__c: this._activeBannerChannelId }) });
            }
            this._showToast('Success', `${filled.length === 1 ? 'Intent target' : filled.length + ' intent targets'} saved`, 'success');
            this.isIntentTargetModalOpen = false;
            await refreshApex(this._wiredResult);
        } catch (e) { this._showToast('Error', e.body?.message || e.message, 'error'); }
        finally { this.isSaving = false; }
    }

    handleDeleteIntentTarget(event) {
        this._pendingDeleteId = event.currentTarget.dataset.itid;
        this._pendingDeleteName = event.currentTarget.dataset.name || 'this intent target';
        this._pendingDeleteType = 'intentTarget';
        this.isDeleteModalOpen = true;
    }

    handleCloseIntentTargetModal() { this.isIntentTargetModalOpen = false; }

    // ── Intent handlers ──────────────────────────────────────────────────────

    handleNewIntent(event) {
        this._activeBannerChannelId = event.currentTarget.dataset.channelid;
        this._intentMode = 'add';
        this._intentPasteText = '';
        this._intentPasteTargetId = '';
        this.isIntentModalOpen = true;
    }

    handleEditAllIntents(event) {
        const channelId = event.currentTarget.dataset.channelid;
        this._activeBannerChannelId = channelId;
        this._intentMode = 'editAll';
        const ch = this._rawChannels.find(c => c.Id === channelId);
        const intents = ch?.Channel_Banner_Intents__r || [];
        this.intentRows = intents.map(i => ({
            key: newKey(),
            id: i.Id,
            intentValue: i.Name || '',
            intentTargetId: i.Intent_Target__c || ''
        }));
        if (!this.intentRows.length) this.intentRows = [newIntentRow()];
        this.isIntentModalOpen = true;
    }

    handleIntentPasteTextChange(event) { this._intentPasteText = event.detail.value; }
    handleIntentPasteTargetChange(event) { this._intentPasteTargetId = event.detail.value; }

    handleIntentRowChange(event) {
        const key = event.currentTarget.dataset.key;
        const rowField = event.currentTarget.dataset.rowfield;
        this.intentRows = this.intentRows.map(r => r.key === key ? { ...r, [rowField]: event.detail.value } : r);
    }

    handleAddIntentRow() { this.intentRows = [...this.intentRows, newIntentRow()]; }

    handleRemoveIntentRow(event) {
        const key = event.currentTarget.dataset.key;
        if (this.intentRows.length === 1) return;
        this.intentRows = this.intentRows.filter(r => r.key !== key);
    }

    async handleSaveIntents() {
        this.isSaving = true;
        try {
            if (this._intentMode === 'add') {
                const lines = (this._intentPasteText || '').split('\n').map(l => l.trim()).filter(l => l);
                if (!lines.length) { this._showToast('Validation', 'Enter at least one intent value', 'error'); this.isSaving = false; return; }
                const records = lines.map(val => ({
                    Name: val,
                    Intent_Target__c: this._intentPasteTargetId || null,
                    Channel__c: this._activeBannerChannelId
                }));
                await saveBannerIntentsBulk({ intentsJson: JSON.stringify(records) });
                this._showToast('Success', `${lines.length === 1 ? 'Intent' : lines.length + ' intents'} saved`, 'success');
            } else {
                const filled = this.intentRows.filter(r => r.intentValue.trim());
                if (!filled.length) { this._showToast('Validation', 'Enter at least one intent value', 'error'); this.isSaving = false; return; }
                const records = filled.map(r => ({
                    ...(r.id ? { Id: r.id } : {}),
                    Name: r.intentValue.trim(),
                    Intent_Target__c: r.intentTargetId || null,
                    Channel__c: this._activeBannerChannelId
                }));
                await saveBannerIntentsBulk({ intentsJson: JSON.stringify(records) });
                this._showToast('Success', `${filled.length === 1 ? 'Intent' : filled.length + ' intents'} saved`, 'success');
            }
            this.isIntentModalOpen = false;
            await refreshApex(this._wiredResult);
        } catch (e) { this._showToast('Error', e.body?.message || e.message, 'error'); }
        finally { this.isSaving = false; }
    }

    handleEditIntent(event) {
        const channelId = event.currentTarget.dataset.channelid;
        this._activeBannerChannelId = channelId;
        this._intentMode = 'editAll';
        const ch = this._rawChannels.find(c => c.Id === channelId);
        const found = ch?.Channel_Banner_Intents__r?.find(i => i.Id === event.currentTarget.dataset.intentid);
        this.intentRows = found
            ? [{ key: newKey(), id: found.Id, intentValue: found.Name || '', intentTargetId: found.Intent_Target__c || '' }]
            : [newIntentRow()];
        this.isIntentModalOpen = true;
    }

    handleDeleteIntent(event) {
        this._pendingDeleteId = event.currentTarget.dataset.intentid;
        this._pendingDeleteName = event.currentTarget.dataset.name || 'this intent';
        this._pendingDeleteType = 'intent';
        this.isDeleteModalOpen = true;
    }

    handleCloseIntentModal() { this.isIntentModalOpen = false; }

    _showToast(title, message, variant) {
        this.dispatchEvent(new ShowToastEvent({ title, message, variant }));
    }
}