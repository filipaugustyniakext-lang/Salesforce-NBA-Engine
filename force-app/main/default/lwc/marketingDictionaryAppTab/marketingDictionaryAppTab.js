import { LightningElement, track, wire } from 'lwc';
import { ShowToastEvent } from 'lightning/platformShowToastEvent';
import { refreshApex } from '@salesforce/apex';
import getChannelRecords from '@salesforce/apex/MarketingDictionaryManagerController.getChannelRecords';
import getBannerIntentTargets from '@salesforce/apex/MarketingDictionaryManagerController.getBannerIntentTargets';
import getBannerIntentRecords from '@salesforce/apex/MarketingDictionaryManagerController.getBannerIntentRecords';
import getBannerPlacementRecords from '@salesforce/apex/MarketingDictionaryManagerController.getBannerPlacementRecords';
import saveIntentTarget from '@salesforce/apex/MarketingDictionaryManagerController.saveIntentTarget';
import deleteIntentTarget from '@salesforce/apex/MarketingDictionaryManagerController.deleteIntentTarget';
import saveBannerIntentsBulk from '@salesforce/apex/MarketingDictionaryManagerController.saveBannerIntentsBulk';
import deleteBannerIntent from '@salesforce/apex/MarketingDictionaryManagerController.deleteBannerIntent';
import getBannerRedirectTargets from '@salesforce/apex/MarketingDictionaryManagerController.getBannerRedirectTargets';
import getBannerRedirectRecords from '@salesforce/apex/MarketingDictionaryManagerController.getBannerRedirectRecords';
import saveRedirectTarget from '@salesforce/apex/MarketingDictionaryManagerController.saveRedirectTarget';
import deleteRedirectTarget from '@salesforce/apex/MarketingDictionaryManagerController.deleteRedirectTarget';
import saveBannerRedirectsBulk from '@salesforce/apex/MarketingDictionaryManagerController.saveBannerRedirectsBulk';
import deleteBannerRedirect from '@salesforce/apex/MarketingDictionaryManagerController.deleteBannerRedirect';
import saveBannerPlacement from '@salesforce/apex/MarketingDictionaryManagerController.saveBannerPlacement';
import saveBannerPlacementsBulk from '@salesforce/apex/MarketingDictionaryManagerController.saveBannerPlacementsBulk';
import deleteBannerPlacement from '@salesforce/apex/MarketingDictionaryManagerController.deleteBannerPlacement';
import getProductOfferingCatalogue from '@salesforce/apex/MarketingDictionaryManagerController.getProductOfferingCatalogue';
import { isBannerChannel } from 'c/marketingDictionaryState';

let _key = 0;
const newKey = () => String(++_key);
const IMPACT_SCORE_LOGIC_HELP =
    'All Campaigns Associated with Placeholders marked with this flag will be considered for Customer Propensity Recount Logic in Data360 Transformation';
const NO_PRODUCT_FAMILY = '__none';
const NO_SCREEN = '__no_screen__';
const idsMatch = (left, right) => {
    if (!left || !right) return false;
    return String(left).substring(0, 15) === String(right).substring(0, 15);
};
const childRows = (relationship) => {
    if (!relationship) return [];
    if (Array.isArray(relationship)) return relationship;
    if (Array.isArray(relationship.records)) return relationship.records;
    return [];
};
const newITRow = (i) => ({ key: newKey(), name: '', label: `Target ${i}` });
const newIntentRow = () => ({ key: newKey(), intentValue: '', intentTargetId: '' });
const newRTRow = (i) => ({ key: newKey(), name: '', label: `Website screen ${i}` });
const newRedirectRow = () => ({ key: newKey(), redirectValue: '', redirectTargetId: '' });
const newPlRow = () => ({ key: newKey(), placeholderId: '', appScreen: '', bannerTypeId: '', productFamilyId: '', description: '', impact: false });
const EMPTY_PLACEMENT = () => ({
    Name: '',
    App_Screen__c: '',
    Banner_Type__c: null,
    Product_Family_Dict__c: null,
    Position_Description__c: '',
    Channel__c: null,
    Impact_Campaign_Score_Logic__c: false
});

export default class MarketingDictionaryAppTab extends LightningElement {
    @track activeSubTab = 'intents';
    @track selectedTargetId = null;
    @track selectedRedirectTargetId = null;
    @track selectedScreenKey = null;
    @track redirectSearch = '';
    @track redirectSortAsc = true;
    @track intentSearch = '';
    @track intentSortCol = 'Name';
    @track intentSortAsc = true;
    @track isLoading = true;
    @track isSaving = false;
    @track _targetRecords = [];
    @track _intentRecords = [];
    @track _redirectTargetRecords = [];
    @track _redirectRecords = [];
    @track _placementRecords = [];

    @track isIntentTargetModalOpen = false;
    @track isEditTargetModalOpen = false;
    @track isEditScreenModalOpen = false;
    @track isIntentModalOpen = false;
    @track isRedirectTargetModalOpen = false;
    @track isEditRedirectTargetModalOpen = false;
    @track isRedirectModalOpen = false;
    @track isPlacementModalOpen = false;
    @track isDeleteModalOpen = false;

    @track intentTargetRows = [newITRow(1)];
    @track editTarget = { Id: null, Name: '' };
    @track editScreen = { key: null, name: '' };
    @track intentRows = [newIntentRow()];
    @track _intentPasteText = '';
    @track _intentPasteTargetId = '';
    @track redirectTargetRows = [newRTRow(1)];
    @track editRedirectTarget = { Id: null, Name: '' };
    @track redirectRows = [newRedirectRow()];
    @track _redirectPasteText = '';
    @track _redirectPasteTargetId = '';
    @track editPlacement = EMPTY_PLACEMENT();
    @track placementRows = [newPlRow()];
    @track placementSearch = '';
    @track placementFamily = '';
    @track placementSortCol = 'Name';
    @track placementSortAsc = true;
    @track _productFamilies = [];

    @track _showTabScrollPrev = false;
    @track _showTabScrollNext = false;

    _wiredResult;
    _rawChannels = [];
    _hostChannelId = null;
    _channelsReady = false;
    _bannerDataReady = false;
    _bannerLoadFailed = false;
    _intentMode = 'add';
    _redirectMode = 'add';
    _placementMode = 'addRows';
    _placementChannelId = null;
    _pendingDeleteId = null;
    _pendingDeleteName = '';
    _pendingDeleteType = '';
    _tabNavScrollEl;

    @wire(getChannelRecords)
    wiredChannels(result) {
        this._wiredResult = result;
        if (result.data) {
            this._rawChannels = result.data;
            this._hostChannelId = this._resolveHostChannelId();
            this._channelsReady = true;
            this._syncLoading();
            this._ensureSelectedTarget();
            this._ensureSelectedScreen();
        } else if (result.error) {
            this._channelsReady = true;
            this._syncLoading();
            this._showToast('Error', 'Failed to load app intents.', 'error');
        }
    }

    connectedCallback() {
        Promise.resolve(getProductOfferingCatalogue())
            .then(rows => {
                this._productFamilies = (rows || []).filter(r => r.Dictionary_Sub_Type__c === 'Product Family');
            })
            .catch(() => { this._productFamilies = []; });
        this._loadBannerData();
    }

    _syncLoading() {
        this.isLoading = !(this._channelsReady && this._bannerDataReady);
    }

    async _loadBannerData() {
        try {
            const [targets, intents, placements, redirectTargets, redirects] = await Promise.all([
                getBannerIntentTargets(),
                getBannerIntentRecords(),
                getBannerPlacementRecords(),
                getBannerRedirectTargets(),
                getBannerRedirectRecords()
            ]);
            this._targetRecords = targets || [];
            this._intentRecords = intents || [];
            this._placementRecords = placements || [];
            this._redirectTargetRecords = redirectTargets || [];
            this._redirectRecords = redirects || [];
            this._bannerLoadFailed = false;
            this._ensureSelectedTarget();
            this._ensureSelectedRedirectTarget();
            this._ensureSelectedScreen();
        } catch (e) {
            this._bannerLoadFailed = true;
            this._showToast('Error', e.body?.message || e.message || 'Failed to load app intents.', 'error');
        } finally {
            this._bannerDataReady = true;
            this._syncLoading();
        }
    }

    async _refreshBannerView() {
        await Promise.all([
            refreshApex(this._wiredResult),
            this._loadBannerData()
        ]);
        this._ensureSelectedTarget();
        this._ensureSelectedRedirectTarget();
        this._ensureSelectedScreen();
    }

    _canonicalTargetId(candidate) {
        const match = this.allTargets.find(t => idsMatch(t.Id, candidate));
        return match ? match.Id : candidate;
    }

    _resolveHostChannelId() {
        const banner = (this._rawChannels || []).find(ch => isBannerChannel(ch));
        if (banner) return banner.Id;
        const withChildren = (this._rawChannels || []).find(ch =>
            childRows(ch.Channel_Banner_Intent_Targets__r).length
            || childRows(ch.Channel_Banner_Intents__r).length
            || childRows(ch.Channel_Banner_Placements__r).length
        );
        return withChildren?.Id || this._rawChannels?.[0]?.Id || null;
    }

    get hasHostChannel() {
        return !!this._hostChannelId;
    }

    get hostMissingMessage() {
        return 'Create a Banner channel first so Intent Targets, Intents, Redirects, and Placeholders have a parent channel record.';
    }

    get isTab() {
        return {
            intents: this.activeSubTab === 'intents',
            redirects: this.activeSubTab === 'redirects',
            placeholders: this.activeSubTab === 'placeholders'
        };
    }

    get vtabClass() {
        const base = 'vtab-item';
        const active = `${base} vtab-item_active`;
        return {
            intents: this.activeSubTab === 'intents' ? active : base,
            redirects: this.activeSubTab === 'redirects' ? active : base,
            placeholders: this.activeSubTab === 'placeholders' ? active : base
        };
    }

    get vtabSelected() {
        return {
            intents: this.activeSubTab === 'intents',
            redirects: this.activeSubTab === 'redirects',
            placeholders: this.activeSubTab === 'placeholders'
        };
    }

    handleSubTabClick(event) {
        this.activeSubTab = event.currentTarget.dataset.tab;
        if (this.activeSubTab === 'redirects') {
            this._ensureSelectedRedirectTarget();
        }
        if (this.activeSubTab === 'placeholders') {
            this._ensureSelectedScreen();
        }
        // eslint-disable-next-line @lwc/lwc/no-async-operation
        requestAnimationFrame(() => this._updateTabNavOverflow());
    }

    get allTargets() {
        const map = new Map();
        const source = this._bannerDataReady && !this._bannerLoadFailed
            ? (this._targetRecords || [])
            : (this._rawChannels || []).flatMap(ch =>
                childRows(ch.Channel_Banner_Intent_Targets__r).map(t => ({ ...t, Channel__c: t.Channel__c || ch.Id }))
            );
        source.forEach(t => {
            if (t?.Id && !map.has(t.Id)) {
                map.set(t.Id, { ...t, Channel__c: t.Channel__c || this._hostChannelId });
            }
        });
        return [...map.values()].sort((a, b) => String(a.Name || '').localeCompare(String(b.Name || '')));
    }

    get allIntents() {
        const source = this._bannerDataReady && !this._bannerLoadFailed
            ? (this._intentRecords || [])
            : (this._rawChannels || []).flatMap(ch =>
                childRows(ch.Channel_Banner_Intents__r).map(intent => ({ ...intent, Channel__c: intent.Channel__c || ch.Id }))
            );
        return source.map(intent => ({
            ...intent,
            Channel__c: intent.Channel__c || this._hostChannelId,
            intentTargetName: intent.Intent_Target__r?.Name || '—'
        }));
    }

    get selectedTarget() {
        return this.allTargets.find(t => idsMatch(t.Id, this.selectedTargetId)) || null;
    }

    get hasSelectedTarget() {
        return !!this.selectedTarget;
    }

    get targetTabs() {
        const counts = {};
        this.allIntents.forEach(i => {
            const tid = i.Intent_Target__c;
            if (!tid) return;
            const key = String(tid).substring(0, 15);
            counts[key] = (counts[key] || 0) + 1;
        });
        return this.allTargets.map(t => {
            const selected = idsMatch(t.Id, this.selectedTargetId);
            return {
                id: t.Id,
                name: t.Name,
                count: counts[String(t.Id).substring(0, 15)] || 0,
                selected,
                itemClass: `target-tab-nav__item${selected ? ' target-tab-nav__item_active' : ''}`,
                navClass: `target-tab-nav__btn${selected ? ' target-tab-nav__btn_active' : ''}`
            };
        });
    }

    get targetTabNavClass() {
        const firstSelected = this.targetTabs[0]?.selected === true;
        return `target-tab-nav slds-m-bottom_small${firstSelected ? ' target-tab-nav_first-active' : ''}`;
    }

    get targetMenuItems() {
        return this.targetTabs.map(tab => ({
            value: tab.id,
            label: `${tab.name} (${tab.count})`,
            checked: tab.selected
        }));
    }

    _screenKey(value) {
        const v = (value || '').trim();
        return v || NO_SCREEN;
    }

    _screenLabel(key) {
        return key === NO_SCREEN ? 'No screen' : key;
    }

    get allScreens() {
        const map = new Map();
        this.allPlacements.forEach(p => {
            const key = this._screenKey(p.App_Screen__c);
            if (!map.has(key)) {
                map.set(key, { key, name: this._screenLabel(key), count: 0 });
            }
            map.get(key).count += 1;
        });
        return [...map.values()].sort((a, b) => {
            if (a.key === NO_SCREEN) return 1;
            if (b.key === NO_SCREEN) return -1;
            return String(a.name).localeCompare(String(b.name));
        });
    }

    get selectedScreen() {
        return this.allScreens.find(s => s.key === this.selectedScreenKey) || null;
    }

    get screenTabs() {
        return this.allScreens.map(s => {
            const selected = s.key === this.selectedScreenKey;
            return {
                id: s.key,
                name: s.name,
                count: s.count,
                selected,
                itemClass: `target-tab-nav__item${selected ? ' target-tab-nav__item_active' : ''}`,
                navClass: `target-tab-nav__btn${selected ? ' target-tab-nav__btn_active' : ''}`
            };
        });
    }

    get screenTabNavClass() {
        const firstSelected = this.screenTabs[0]?.selected === true;
        return `target-tab-nav slds-m-bottom_small${firstSelected ? ' target-tab-nav_first-active' : ''}`;
    }

    get screenMenuItems() {
        return this.screenTabs.map(tab => ({
            value: tab.id,
            label: `${tab.name} (${tab.count})`,
            checked: tab.selected
        }));
    }


    get showTabScrollPrev() {
        return this._showTabScrollPrev;
    }

    get showTabScrollNext() {
        return this._showTabScrollNext;
    }

    renderedCallback() {
        const scrollEl = this.template.querySelector('.target-tab-nav__scroll');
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

    _scrollSelectedTabIntoView(selectedId) {
        const el = this._tabNavScrollEl;
        if (!el || !selectedId) return;
        const btn = el.querySelector(`.target-tab-nav__btn[data-id="${selectedId}"]`);
        if (btn && typeof btn.scrollIntoView === 'function') {
            btn.scrollIntoView({ inline: 'nearest', block: 'nearest', behavior: 'smooth' });
        }
        // eslint-disable-next-line @lwc/lwc/no-async-operation
        requestAnimationFrame(() => this._updateTabNavOverflow());
    }

    _scrollSelectedTargetIntoView() {
        this._scrollSelectedTabIntoView(this.selectedTargetId);
    }

    _scrollSelectedScreenIntoView() {
        this._scrollSelectedTabIntoView(this.selectedScreenKey);
    }

    _ensureSelectedTarget() {
        const targets = this.allTargets;
        if (!targets.length) {
            if (this.selectedTargetId) this.selectedTargetId = null;
            return;
        }
        if (!targets.some(t => idsMatch(t.Id, this.selectedTargetId))) {
            this.selectedTargetId = targets[0].Id;
        }
    }

    _ensureSelectedScreen() {
        const screens = this.allScreens;
        if (!screens.length) {
            if (this.selectedScreenKey) this.selectedScreenKey = null;
            return;
        }
        if (!screens.some(s => s.key === this.selectedScreenKey)) {
            this.selectedScreenKey = screens[0].key;
        }
    }

    get filteredIntents() {
        const q = (this.intentSearch || '').toLowerCase();
        let list = this.allIntents.filter(i =>
            !this.selectedTargetId || idsMatch(i.Intent_Target__c, this.selectedTargetId)
        );
        if (q) {
            list = list.filter(i =>
                (i.Name || '').toLowerCase().includes(q)
                || (i.intentTargetName || '').toLowerCase().includes(q)
            );
        }
        const col = this.intentSortCol;
        const asc = this.intentSortAsc;
        list = [...list].sort((a, b) => {
            const av = col === 'Intent_Target__r.Name'
                ? (a.intentTargetName || '').toLowerCase()
                : (a.Name || '').toLowerCase();
            const bv = col === 'Intent_Target__r.Name'
                ? (b.intentTargetName || '').toLowerCase()
                : (b.Name || '').toLowerCase();
            if (av < bv) return asc ? -1 : 1;
            if (av > bv) return asc ? 1 : -1;
            return 0;
        });
        return list;
    }

    get hasIntents() {
        return this.filteredIntents.length > 0;
    }

    get intentCountInTarget() {
        return this.filteredIntents.length;
    }

    get intentCountLabel() {
        const shown = this.filteredIntents.length;
        const total = this.selectedTargetId
            ? this.allIntents.filter(i => idsMatch(i.Intent_Target__c, this.selectedTargetId)).length
            : this.allIntents.length;
        const search = (this.intentSearch || '').trim();
        if (search && shown < total) return `Showing ${shown} of ${total} intents matching "${search}"`;
        return `${shown} intent${shown !== 1 ? 's' : ''}`;
    }

    get emptyIntentsMessage() {
        if (!this.hasHostChannel) return this.hostMissingMessage;
        if (!this.allTargets.length) {
            return 'No intent targets yet. Use + to create a target, then add intents.';
        }
        return 'No intents in this target yet.';
    }

    get intentSortIconValue() {
        return this.intentSortCol === 'Name'
            ? (this.intentSortAsc ? 'utility:arrowup' : 'utility:arrowdown')
            : 'utility:sort';
    }

    get targetOptions() {
        return this.allTargets.map(t => ({ label: t.Name, value: t.Id }));
    }

    get intentTargetSaveLabel() {
        const n = this.intentTargetRows.filter(r => r.name.trim()).length;
        return n > 1 ? `Save ${n} Targets` : 'Save Target';
    }

    get isSingleIntentTargetRow() {
        return this.intentTargetRows.length === 1;
    }

    get intentModalTitle() {
        return this._intentMode === 'editAll' ? 'Edit Intents' : 'Add Intents';
    }

    get isAddIntentMode() {
        return this._intentMode === 'add';
    }

    get isSingleIntentRow() {
        return this.intentRows.length === 1;
    }

    get intentSaveLabel() {
        if (this._intentMode === 'add') {
            const lines = (this._intentPasteText || '').split('\n').filter(l => l.trim()).length;
            return lines > 1 ? `Save ${lines} Intents` : 'Save Intent';
        }
        const n = this.intentRows.filter(r => r.intentValue.trim()).length;
        return n > 1 ? `Save ${n} Intents` : 'Save Intent';
    }

    get intentPasteText() { return this._intentPasteText || ''; }
    get intentPasteTargetId() { return this._intentPasteTargetId || ''; }
    get pendingDeleteName() { return this._pendingDeleteName; }
    get deleteConfirmMessage() {
        if (this._pendingDeleteType === 'intentTarget') {
            return `Delete intent target "${this._pendingDeleteName}"? Intents mapped to it will lose their target link.`;
        }
        if (this._pendingDeleteType === 'redirectTarget') {
            return `Delete website screen "${this._pendingDeleteName}"? Redirects mapped to it will lose their screen link.`;
        }
        if (this._pendingDeleteType === 'redirect') {
            return `Delete redirect "${this._pendingDeleteName}"?`;
        }
        if (this._pendingDeleteType === 'placement') {
            return `Delete placeholder "${this._pendingDeleteName}"?`;
        }
        if (this._pendingDeleteType === 'screen') {
            return `Delete all placeholders on screen "${this._pendingDeleteName}"?`;
        }
        return `Delete intent "${this._pendingDeleteName}"?`;
    }

    get impactScoreLogicHelp() { return IMPACT_SCORE_LOGIC_HELP; }

    get productFamilyPickerOptions() {
        const options = this._productFamilies.map(r => ({ label: r.Name, value: r.Id }));
        return [{ label: '— None —', value: '' }, ...options];
    }

    get allPlacements() {
        const source = this._bannerDataReady && !this._bannerLoadFailed
            ? (this._placementRecords || [])
            : (this._rawChannels || []).flatMap(ch =>
                childRows(ch.Channel_Banner_Placements__r).map(placement => ({
                    ...placement,
                    Channel__c: placement.Channel__c || ch.Id
                }))
            );
        return source.map(placement => ({
            ...placement,
            Channel__c: placement.Channel__c || this._hostChannelId,
            bannerTypeName: placement.Banner_Type__r?.Name || '—',
            productFamilyName: placement.Product_Family_Dict__r?.Name || '—'
        }));
    }

    get placementsInSelectedScreen() {
        if (!this.selectedScreenKey) return this.allPlacements;
        return this.allPlacements.filter(p => this._screenKey(p.App_Screen__c) === this.selectedScreenKey);
    }

    get placementFamilyOptions() {
        return this._buildPlacementFamilyOptions(this.placementsInSelectedScreen);
    }

    get filteredPlacements() {
        return this._filterAndSortPlacements(this.placementsInSelectedScreen).map(p => ({
            ...p,
            bannerTypeName: p.bannerTypeName || '—',
            productFamilyName: p.productFamilyName || '—'
        }));
    }

    get hasPlacements() {
        return this.filteredPlacements.length > 0;
    }

    get placementEmptyLabel() {
        if (!this.hasHostChannel) return this.hostMissingMessage;
        if (!this.allPlacements.length) {
            return 'No placeholders defined yet.';
        }
        if (!this.placementsInSelectedScreen.length) {
            return 'No placeholders in this screen yet.';
        }
        return 'No placeholders match the current search and filter.';
    }

    get placementCountLabel() {
        const shown = this.filteredPlacements.length;
        const total = this.placementsInSelectedScreen.length;
        const desc = this._placementFilterDescription();
        if (desc && shown < total) {
            return `Showing ${shown} of ${total} placeholders matching ${desc}`;
        }
        return `${shown} placeholder${shown !== 1 ? 's' : ''}`;
    }

    get sortIconName() { return this._placementSortIcon('Name'); }
    get sortIconScreen() { return this._placementSortIcon('App_Screen__c'); }
    get sortIconType() { return this._placementSortIcon('Banner_Type__r.Name'); }
    get sortIconFamily() { return this._placementSortIcon('Product_Family_Dict__r.Name'); }

    get isEditOnePlacementMode() { return this._placementMode === 'editOne'; }
    get isEditAllPlacementMode() { return this._placementMode === 'editAll'; }
    get isAddPlacementMode() { return this._placementMode === 'addRows'; }
    get isSinglePlacementRow() { return this.placementRows.length === 1; }

    get placementModalTitle() {
        if (this._placementMode === 'editOne') return 'Edit Placeholder';
        if (this._placementMode === 'editAll') return 'Edit All Placeholders';
        return 'Add Banner Placeholders';
    }

    get placementSaveLabel() {
        if (this._placementMode === 'editOne') return 'Save';
        const n = this.placementRows.filter(r => r.placeholderId.trim()).length;
        return n > 1 ? `Save ${n}` : 'Save';
    }

    get activeBannerTypeOptions() {
        const channelId = this._placementChannelId || this._hostChannelId;
        const ch = (this._rawChannels || []).find(c => c.Id === channelId)
            || (this._rawChannels || []).find(c => isBannerChannel(c));
        if (!ch?.Channel_Banner_Types__r?.length) {
            return [{ label: '— None —', value: '' }];
        }
        const opts = ch.Channel_Banner_Types__r.map(bt => ({ label: bt.Name, value: bt.Id }));
        return [{ label: '— None —', value: '' }, ...opts];
    }

    _filterAndSortPlacements(placements) {
        let list = [...placements];
        const q = (this.placementSearch || '').toLowerCase().trim();
        if (q) {
            list = list.filter(p =>
                (p.Name || '').toLowerCase().includes(q)
                || (p.App_Screen__c || '').toLowerCase().includes(q)
                || (p.Banner_Type__r?.Name || '').toLowerCase().includes(q)
                || (p.Product_Family_Dict__r?.Name || '').toLowerCase().includes(q)
                || (p.Position_Description__c || '').toLowerCase().includes(q)
            );
        }
        const family = this.placementFamily || '';
        if (family === NO_PRODUCT_FAMILY) {
            list = list.filter(p => !p.Product_Family_Dict__c);
        } else if (family) {
            list = list.filter(p => p.Product_Family_Dict__c === family);
        }
        const col = this.placementSortCol;
        const asc = this.placementSortAsc ? 1 : -1;
        list.sort((a, b) => {
            let av;
            let bv;
            if (col === 'Banner_Type__r.Name') {
                av = (a.Banner_Type__r?.Name || '').toLowerCase();
                bv = (b.Banner_Type__r?.Name || '').toLowerCase();
            } else if (col === 'Product_Family_Dict__r.Name') {
                av = (a.Product_Family_Dict__r?.Name || '').toLowerCase();
                bv = (b.Product_Family_Dict__r?.Name || '').toLowerCase();
            } else {
                av = (a[col] || '').toLowerCase();
                bv = (b[col] || '').toLowerCase();
            }
            if (av < bv) return -1 * asc;
            if (av > bv) return 1 * asc;
            return 0;
        });
        return list;
    }

    _buildPlacementFamilyOptions(placements) {
        const used = new Map();
        let hasUnmapped = false;
        placements.forEach(p => {
            if (p.Product_Family_Dict__c) {
                used.set(p.Product_Family_Dict__c, p.Product_Family_Dict__r?.Name || p.Product_Family_Dict__c);
            } else {
                hasUnmapped = true;
            }
        });
        const families = [...used.entries()]
            .map(([value, label]) => ({ label, value }))
            .sort((a, b) => a.label.localeCompare(b.label));
        return [
            { label: 'All product families', value: '' },
            ...(hasUnmapped ? [{ label: 'No product family', value: NO_PRODUCT_FAMILY }] : []),
            ...families
        ];
    }

    _placementFilterDescription() {
        const parts = [];
        const search = (this.placementSearch || '').trim();
        if (search) parts.push(`"${search}"`);
        if (this.placementFamily) {
            const option = this.placementFamilyOptions.find(o => o.value === this.placementFamily);
            parts.push(option ? option.label : 'the selected product family');
        }
        return parts.join(' and ');
    }

    _placementSortIcon(col) {
        if (this.placementSortCol !== col) return 'utility:arrowdown';
        return this.placementSortAsc ? 'utility:arrowup' : 'utility:arrowdown';
    }

    handleTargetTabClick(event) {
        event.preventDefault();
        const id = event.currentTarget.dataset.id;
        if (id) {
            this.selectedTargetId = this._canonicalTargetId(id);
            this._scrollSelectedTargetIntoView();
        }
    }

    handleTargetMenuSelect(event) {
        const id = event.detail.value;
        if (id) {
            this.selectedTargetId = this._canonicalTargetId(id);
            this._scrollSelectedTargetIntoView();
        }
    }

    handleTabNavScroll() {
        this._updateTabNavOverflow();
    }

    handleTabNavScrollPrev() {
        this._tabNavScrollEl?.scrollBy({ left: -160, behavior: 'smooth' });
    }

    handleTabNavScrollNext() {
        this._tabNavScrollEl?.scrollBy({ left: 160, behavior: 'smooth' });
    }

    handleIntentSearch(event) {
        this.intentSearch = event.target.value;
    }

    handleIntentSort(event) {
        const col = event.currentTarget.dataset.col;
        if (!col) return;
        if (this.intentSortCol === col) {
            this.intentSortAsc = !this.intentSortAsc;
        } else {
            this.intentSortCol = col;
            this.intentSortAsc = true;
        }
    }

    handleNewTarget(event) {
        if (event) event.preventDefault();
        if (!this._hostChannelId) {
            this._showToast('Validation', this.hostMissingMessage, 'warning');
            return;
        }
        this.intentTargetRows = [newITRow(1)];
        this.isIntentTargetModalOpen = true;
    }

    handleEditTarget() {
        if (!this.selectedTarget) return;
        this.editTarget = { Id: this.selectedTarget.Id, Name: this.selectedTarget.Name || '' };
        this.isEditTargetModalOpen = true;
    }

    handleEditTargetNameChange(event) {
        this.editTarget = { ...this.editTarget, Name: event.detail.value };
    }

    closeEditTargetModal() {
        this.isEditTargetModalOpen = false;
    }

    async handleSaveEditTarget() {
        if (!this.editTarget.Name?.trim()) {
            this._showToast('Validation', 'Target name is required.', 'warning');
            return;
        }
        this.isSaving = true;
        try {
            await saveIntentTarget({
                intentTargetJson: JSON.stringify({
                    Id: this.editTarget.Id,
                    Name: this.editTarget.Name.trim(),
                    Channel__c: this.selectedTarget.Channel__c || this._hostChannelId
                })
            });
            this._showToast('Success', 'Intent target saved', 'success');
            this.isEditTargetModalOpen = false;
            await this._refreshBannerView();
        } catch (e) {
            this._showToast('Error', e.body?.message || e.message, 'error');
        } finally {
            this.isSaving = false;
        }
    }

    handleIntentTargetRowChange(event) {
        const key = event.currentTarget.dataset.key;
        this.intentTargetRows = this.intentTargetRows.map(r =>
            r.key === key ? { ...r, name: event.detail.value } : r
        );
    }

    handleAddIntentTargetRow() {
        this.intentTargetRows = [...this.intentTargetRows, newITRow(this.intentTargetRows.length + 1)];
    }

    handleRemoveIntentTargetRow(event) {
        const key = event.currentTarget.dataset.key;
        if (this.intentTargetRows.length === 1) return;
        this.intentTargetRows = this.intentTargetRows
            .filter(r => r.key !== key)
            .map((r, i) => ({ ...r, label: `Target ${i + 1}` }));
    }

    async handleSaveIntentTargets() {
        const filled = this.intentTargetRows.filter(r => r.name.trim());
        if (!filled.length) {
            this._showToast('Validation', 'Enter at least one intent target name', 'error');
            return;
        }
        if (!this._hostChannelId) {
            this._showToast('Validation', this.hostMissingMessage, 'warning');
            return;
        }
        this.isSaving = true;
        try {
            let lastName = '';
            for (const row of filled) {
                lastName = row.name.trim();
                await saveIntentTarget({
                    intentTargetJson: JSON.stringify({
                        Name: lastName,
                        Channel__c: this._hostChannelId
                    })
                });
            }
            this._showToast(
                'Success',
                `${filled.length === 1 ? 'Intent target' : `${filled.length} intent targets`} saved`,
                'success'
            );
            this.isIntentTargetModalOpen = false;
            await this._refreshBannerView();
            const created = this.allTargets.find(t => t.Name === lastName);
            if (created) this.selectedTargetId = created.Id;
        } catch (e) {
            this._showToast('Error', e.body?.message || e.message, 'error');
        } finally {
            this.isSaving = false;
        }
    }

    handleCloseIntentTargetModal() {
        this.isIntentTargetModalOpen = false;
    }

    handleDeleteTarget() {
        if (!this.selectedTarget) return;
        this._pendingDeleteId = this.selectedTarget.Id;
        this._pendingDeleteName = this.selectedTarget.Name || 'this intent target';
        this._pendingDeleteType = 'intentTarget';
        this.isDeleteModalOpen = true;
    }

    handleNewIntent() {
        if (!this._hostChannelId) {
            this._showToast('Validation', this.hostMissingMessage, 'warning');
            return;
        }
        this._intentMode = 'add';
        this._intentPasteText = '';
        this._intentPasteTargetId = this.selectedTargetId || '';
        this.isIntentModalOpen = true;
    }

    handleEditAllIntents() {
        this._intentMode = 'editAll';
        const intents = this.filteredIntents;
        this.intentRows = intents.map(i => ({
            key: newKey(),
            id: i.Id,
            intentValue: i.Name || '',
            intentTargetId: i.Intent_Target__c || ''
        }));
        if (!this.intentRows.length) this.intentRows = [newIntentRow()];
        this.isIntentModalOpen = true;
    }

    handleEditIntent(event) {
        const intentId = event.currentTarget.dataset.intentid;
        const found = this.allIntents.find(i => i.Id === intentId);
        this._intentMode = 'editAll';
        this.intentRows = found
            ? [{
                key: newKey(),
                id: found.Id,
                intentValue: found.Name || '',
                intentTargetId: found.Intent_Target__c || ''
            }]
            : [newIntentRow()];
        this.isIntentModalOpen = true;
    }

    handleIntentPasteTextChange(event) { this._intentPasteText = event.detail.value; }
    handleIntentPasteTargetChange(event) { this._intentPasteTargetId = event.detail.value; }

    handleIntentRowChange(event) {
        const key = event.currentTarget.dataset.key;
        const rowField = event.currentTarget.dataset.rowfield;
        this.intentRows = this.intentRows.map(r =>
            r.key === key ? { ...r, [rowField]: event.detail.value } : r
        );
    }

    handleAddIntentRow() {
        this.intentRows = [...this.intentRows, newIntentRow()];
    }

    handleRemoveIntentRow(event) {
        const key = event.currentTarget.dataset.key;
        if (this.intentRows.length === 1) return;
        this.intentRows = this.intentRows.filter(r => r.key !== key);
    }

    async handleSaveIntents() {
        if (!this._hostChannelId) {
            this._showToast('Validation', this.hostMissingMessage, 'warning');
            return;
        }
        this.isSaving = true;
        try {
            if (this._intentMode === 'add') {
                const lines = (this._intentPasteText || '').split('\n').map(l => l.trim()).filter(Boolean);
                if (!lines.length) {
                    this._showToast('Validation', 'Enter at least one intent value', 'error');
                    this.isSaving = false;
                    return;
                }
                const targetId = this._canonicalTargetId(this._intentPasteTargetId || this.selectedTargetId) || null;
                const channelId = this.selectedTarget?.Channel__c || this._hostChannelId;
                const records = lines.map(val => ({
                    Name: val,
                    Intent_Target__c: targetId,
                    Channel__c: channelId
                }));
                await saveBannerIntentsBulk({ intentsJson: JSON.stringify(records) });
                this._showToast(
                    'Success',
                    `${lines.length === 1 ? 'Intent' : `${lines.length} intents`} saved`,
                    'success'
                );
            } else {
                const filled = this.intentRows.filter(r => r.intentValue.trim());
                if (!filled.length) {
                    this._showToast('Validation', 'Enter at least one intent value', 'error');
                    this.isSaving = false;
                    return;
                }
                const records = filled.map(r => {
                    const existing = r.id ? this.allIntents.find(i => i.Id === r.id) : null;
                    return {
                        ...(r.id ? { Id: r.id } : {}),
                        Name: r.intentValue.trim(),
                        Intent_Target__c: r.intentTargetId || null,
                        Channel__c: existing?.Channel__c || this.selectedTarget?.Channel__c || this._hostChannelId
                    };
                });
                await saveBannerIntentsBulk({ intentsJson: JSON.stringify(records) });
                this._showToast(
                    'Success',
                    `${filled.length === 1 ? 'Intent' : `${filled.length} intents`} saved`,
                    'success'
                );
            }
            this.isIntentModalOpen = false;
            if (this._intentMode === 'add' && (this._intentPasteTargetId || this.selectedTargetId)) {
                this.selectedTargetId = this._canonicalTargetId(this._intentPasteTargetId || this.selectedTargetId);
            }
            await this._refreshBannerView();
        } catch (e) {
            this._showToast('Error', e.body?.message || e.message, 'error');
        } finally {
            this.isSaving = false;
        }
    }

    handleCloseIntentModal() {
        this.isIntentModalOpen = false;
    }

    handleDeleteIntent(event) {
        this._pendingDeleteId = event.currentTarget.dataset.intentid;
        this._pendingDeleteName = event.currentTarget.dataset.name || 'this intent';
        this._pendingDeleteType = 'intent';
        this.isDeleteModalOpen = true;
    }

    handleCancelDelete() {
        this._pendingDeleteId = null;
        this._pendingDeleteName = '';
        this._pendingDeleteType = '';
        this.isDeleteModalOpen = false;
    }

    async handleConfirmDelete() {
        const id = this._pendingDeleteId;
        const type = this._pendingDeleteType;
        this.isDeleteModalOpen = false;
        this._pendingDeleteId = null;
        this._pendingDeleteName = '';
        this._pendingDeleteType = '';
        try {
            if (type === 'intentTarget') {
                await deleteIntentTarget({ recordId: id });
                this._showToast('Success', 'Intent target deleted', 'success');
            } else if (type === 'redirectTarget') {
                await deleteRedirectTarget({ recordId: id });
                this._showToast('Success', 'Website screen deleted', 'success');
            } else if (type === 'redirect') {
                await deleteBannerRedirect({ recordId: id });
                this._showToast('Success', 'Redirect deleted', 'success');
            } else if (type === 'placement') {
                await deleteBannerPlacement({ recordId: id });
                this._showToast('Success', 'Placeholder deleted', 'success');
            } else if (type === 'screen') {
                const toDelete = this.allPlacements.filter(p => this._screenKey(p.App_Screen__c) === id);
                for (const pl of toDelete) {
                    await deleteBannerPlacement({ recordId: pl.Id });
                }
                this._showToast(
                    'Success',
                    `${toDelete.length === 1 ? 'Placeholder' : `${toDelete.length} placeholders`} deleted`,
                    'success'
                );
            } else {
                await deleteBannerIntent({ recordId: id });
                this._showToast('Success', 'Intent deleted', 'success');
            }
            await this._refreshBannerView();
            this._ensureSelectedTarget();
            this._ensureSelectedScreen();
        } catch (e) {
            this._showToast('Error', e.body?.message || e.message || 'Delete failed.', 'error');
        }
    }

    // ── Redirects (website screens) ──────────────────────────────────────

    get allRedirectTargets() {
        const map = new Map();
        (this._redirectTargetRecords || []).forEach(t => {
            if (t?.Id && !map.has(t.Id)) {
                map.set(t.Id, { ...t, Channel__c: t.Channel__c || this._hostChannelId });
            }
        });
        return [...map.values()].sort((a, b) => String(a.Name || '').localeCompare(String(b.Name || '')));
    }

    get allRedirects() {
        return (this._redirectRecords || []).map(redirect => ({
            ...redirect,
            Channel__c: redirect.Channel__c || this._hostChannelId,
            redirectTargetName: redirect.Redirect_Target__r?.Name || '—'
        }));
    }

    get selectedRedirectTarget() {
        return this.allRedirectTargets.find(t => idsMatch(t.Id, this.selectedRedirectTargetId)) || null;
    }

    get redirectTargetTabs() {
        const counts = {};
        this.allRedirects.forEach(r => {
            const tid = r.Redirect_Target__c;
            if (tid) counts[tid] = (counts[tid] || 0) + 1;
        });
        return this.allRedirectTargets.map(t => {
            const selected = idsMatch(t.Id, this.selectedRedirectTargetId);
            return {
                id: t.Id,
                name: t.Name,
                count: this.allRedirects.filter(r => idsMatch(r.Redirect_Target__c, t.Id)).length,
                selected,
                itemClass: `target-tab-nav__item${selected ? ' target-tab-nav__item_active' : ''}`,
                navClass: `target-tab-nav__btn${selected ? ' target-tab-nav__btn_active' : ''}`
            };
        });
    }

    get redirectTabNavClass() {
        const firstSelected = this.redirectTargetTabs[0]?.selected === true;
        return `target-tab-nav slds-m-bottom_small${firstSelected ? ' target-tab-nav_first-active' : ''}`;
    }

    get redirectTargetMenuItems() {
        return this.redirectTargetTabs.map(tab => ({
            label: `${tab.name} (${tab.count})`,
            value: tab.id,
            checked: tab.selected
        }));
    }

    _ensureSelectedRedirectTarget() {
        const targets = this.allRedirectTargets;
        if (!targets.length) {
            if (this.selectedRedirectTargetId) this.selectedRedirectTargetId = null;
            return;
        }
        if (!targets.some(t => idsMatch(t.Id, this.selectedRedirectTargetId))) {
            this.selectedRedirectTargetId = targets[0].Id;
        }
    }

    _canonicalRedirectTargetId(candidate) {
        const match = this.allRedirectTargets.find(t => idsMatch(t.Id, candidate));
        return match ? match.Id : candidate;
    }

    handleRedirectTargetTabClick(event) {
        event.preventDefault();
        const id = event.currentTarget.dataset.id;
        if (id) {
            this.selectedRedirectTargetId = id;
            this._scrollSelectedTabIntoView(id);
        }
    }

    handleRedirectTargetMenuSelect(event) {
        const id = event.detail.value;
        if (id) {
            this.selectedRedirectTargetId = id;
            this._scrollSelectedTabIntoView(id);
        }
    }

    handleRedirectSearch(event) {
        this.redirectSearch = event.detail.value;
    }

    handleRedirectSort() {
        this.redirectSortAsc = !this.redirectSortAsc;
    }

    get filteredRedirects() {
        let list = this.allRedirects.filter(r =>
            !this.selectedRedirectTargetId || idsMatch(r.Redirect_Target__c, this.selectedRedirectTargetId)
        );
        const q = (this.redirectSearch || '').trim().toLowerCase();
        if (q) {
            list = list.filter(r =>
                (r.Name || '').toLowerCase().includes(q)
                || (r.redirectTargetName || '').toLowerCase().includes(q)
            );
        }
        const asc = this.redirectSortAsc;
        return [...list].sort((a, b) => {
            const av = (a.Name || '').toLowerCase();
            const bv = (b.Name || '').toLowerCase();
            if (av < bv) return asc ? -1 : 1;
            if (av > bv) return asc ? 1 : -1;
            return 0;
        });
    }

    get hasRedirects() {
        return this.filteredRedirects.length > 0;
    }

    get redirectCountLabel() {
        const shown = this.filteredRedirects.length;
        const total = this.selectedRedirectTargetId
            ? this.allRedirects.filter(r => idsMatch(r.Redirect_Target__c, this.selectedRedirectTargetId)).length
            : this.allRedirects.length;
        const search = (this.redirectSearch || '').trim();
        if (search && shown < total) return `Showing ${shown} of ${total} redirects matching "${search}"`;
        return `${shown} redirect${shown !== 1 ? 's' : ''}`;
    }

    get emptyRedirectsMessage() {
        if (this._bannerLoadFailed) return 'Redirects could not be loaded.';
        if (!this.hasHostChannel) return this.hostMissingMessage;
        if (!this.allRedirectTargets.length) {
            return 'No website screens yet. Use + to create a website screen, then add redirects.';
        }
        return 'No redirects for this website screen yet.';
    }

    get redirectSortIconValue() {
        return this.redirectSortAsc ? 'utility:arrowup' : 'utility:arrowdown';
    }

    get redirectTargetOptions() {
        return this.allRedirectTargets.map(t => ({ label: t.Name, value: t.Id }));
    }

    get redirectTargetSaveLabel() {
        const n = this.redirectTargetRows.filter(r => r.name.trim()).length;
        return n > 1 ? `Save ${n} Website Screens` : 'Save Website Screen';
    }

    get isSingleRedirectTargetRow() {
        return this.redirectTargetRows.length === 1;
    }

    get redirectModalTitle() {
        return this._redirectMode === 'editAll' ? 'Edit Redirects' : 'Add Redirects';
    }

    get isAddRedirectMode() {
        return this._redirectMode === 'add';
    }

    get isSingleRedirectRow() {
        return this.redirectRows.length === 1;
    }

    get redirectSaveLabel() {
        if (this._redirectMode === 'add') {
            const lines = (this._redirectPasteText || '').split('\n').filter(l => l.trim()).length;
            return lines > 1 ? `Save ${lines} Redirects` : 'Save Redirect';
        }
        const n = this.redirectRows.filter(r => r.redirectValue.trim()).length;
        return n > 1 ? `Save ${n} Redirects` : 'Save Redirect';
    }

    get redirectPasteText() { return this._redirectPasteText || ''; }
    get redirectPasteTargetId() { return this._redirectPasteTargetId || ''; }

    handleNewRedirectTarget() {
        if (!this._hostChannelId) {
            this._showToast('Validation', this.hostMissingMessage, 'warning');
            return;
        }
        this.redirectTargetRows = [newRTRow(1)];
        this.isRedirectTargetModalOpen = true;
    }

    handleEditRedirectTarget() {
        if (!this.selectedRedirectTarget) return;
        this.editRedirectTarget = {
            Id: this.selectedRedirectTarget.Id,
            Name: this.selectedRedirectTarget.Name || ''
        };
        this.isEditRedirectTargetModalOpen = true;
    }

    handleEditRedirectTargetNameChange(event) {
        this.editRedirectTarget = { ...this.editRedirectTarget, Name: event.detail.value };
    }

    closeEditRedirectTargetModal() {
        this.isEditRedirectTargetModalOpen = false;
    }

    async handleSaveEditRedirectTarget() {
        if (!this.editRedirectTarget.Name?.trim()) {
            this._showToast('Validation', 'Website screen name is required.', 'warning');
            return;
        }
        this.isSaving = true;
        try {
            await saveRedirectTarget({
                redirectTargetJson: JSON.stringify({
                    Id: this.editRedirectTarget.Id,
                    Name: this.editRedirectTarget.Name.trim(),
                    Channel__c: this.selectedRedirectTarget.Channel__c || this._hostChannelId
                })
            });
            this._showToast('Success', 'Website screen saved', 'success');
            this.isEditRedirectTargetModalOpen = false;
            await this._refreshBannerView();
        } catch (e) {
            this._showToast('Error', e.body?.message || e.message, 'error');
        } finally {
            this.isSaving = false;
        }
    }

    handleRedirectTargetRowChange(event) {
        const key = event.currentTarget.dataset.key;
        this.redirectTargetRows = this.redirectTargetRows.map(r =>
            r.key === key ? { ...r, name: event.detail.value } : r
        );
    }

    handleAddRedirectTargetRow() {
        this.redirectTargetRows = [...this.redirectTargetRows, newRTRow(this.redirectTargetRows.length + 1)];
    }

    handleRemoveRedirectTargetRow(event) {
        const key = event.currentTarget.dataset.key;
        if (this.redirectTargetRows.length === 1) return;
        this.redirectTargetRows = this.redirectTargetRows.filter(r => r.key !== key);
    }

    async handleSaveRedirectTargets() {
        const filled = this.redirectTargetRows.filter(r => r.name.trim());
        if (!filled.length) {
            this._showToast('Validation', 'Enter at least one website screen name', 'error');
            return;
        }
        if (!this._hostChannelId) {
            this._showToast('Validation', this.hostMissingMessage, 'warning');
            return;
        }
        this.isSaving = true;
        try {
            let lastName = '';
            for (const row of filled) {
                lastName = row.name.trim();
                await saveRedirectTarget({
                    redirectTargetJson: JSON.stringify({
                        Name: lastName,
                        Channel__c: this._hostChannelId
                    })
                });
            }
            this._showToast(
                'Success',
                `${filled.length === 1 ? 'Website screen' : `${filled.length} website screens`} saved`,
                'success'
            );
            this.isRedirectTargetModalOpen = false;
            await this._refreshBannerView();
            const created = this.allRedirectTargets.find(t => t.Name === lastName);
            if (created) this.selectedRedirectTargetId = created.Id;
        } catch (e) {
            this._showToast('Error', e.body?.message || e.message, 'error');
        } finally {
            this.isSaving = false;
        }
    }

    handleCloseRedirectTargetModal() {
        this.isRedirectTargetModalOpen = false;
    }

    handleDeleteRedirectTarget() {
        if (!this.selectedRedirectTarget) return;
        this._pendingDeleteId = this.selectedRedirectTarget.Id;
        this._pendingDeleteName = this.selectedRedirectTarget.Name || 'this website screen';
        this._pendingDeleteType = 'redirectTarget';
        this.isDeleteModalOpen = true;
    }

    handleNewRedirect() {
        if (!this._hostChannelId) {
            this._showToast('Validation', this.hostMissingMessage, 'warning');
            return;
        }
        this._redirectMode = 'add';
        this._redirectPasteText = '';
        this._redirectPasteTargetId = this.selectedRedirectTargetId || '';
        this.isRedirectModalOpen = true;
    }

    handleEditAllRedirects() {
        this._redirectMode = 'editAll';
        this.redirectRows = this.filteredRedirects.map(r => ({
            key: newKey(),
            id: r.Id,
            redirectValue: r.Name || '',
            redirectTargetId: r.Redirect_Target__c || ''
        }));
        if (!this.redirectRows.length) this.redirectRows = [newRedirectRow()];
        this.isRedirectModalOpen = true;
    }

    handleEditRedirect(event) {
        const redirectId = event.currentTarget.dataset.redirectid;
        const found = this.allRedirects.find(r => idsMatch(r.Id, redirectId));
        this._redirectMode = 'editAll';
        this.redirectRows = found
            ? [{
                key: newKey(),
                id: found.Id,
                redirectValue: found.Name || '',
                redirectTargetId: found.Redirect_Target__c || ''
            }]
            : [newRedirectRow()];
        this.isRedirectModalOpen = true;
    }

    handleRedirectPasteTextChange(event) { this._redirectPasteText = event.detail.value; }
    handleRedirectPasteTargetChange(event) { this._redirectPasteTargetId = event.detail.value; }

    handleRedirectRowChange(event) {
        const key = event.currentTarget.dataset.key;
        const rowField = event.currentTarget.dataset.rowfield;
        this.redirectRows = this.redirectRows.map(r =>
            r.key === key ? { ...r, [rowField]: event.detail.value } : r
        );
    }

    handleAddRedirectRow() {
        this.redirectRows = [...this.redirectRows, newRedirectRow()];
    }

    handleRemoveRedirectRow(event) {
        const key = event.currentTarget.dataset.key;
        if (this.redirectRows.length === 1) return;
        this.redirectRows = this.redirectRows.filter(r => r.key !== key);
    }

    async handleSaveRedirects() {
        if (!this._hostChannelId) {
            this._showToast('Validation', this.hostMissingMessage, 'warning');
            return;
        }
        this.isSaving = true;
        try {
            if (this._redirectMode === 'add') {
                const lines = (this._redirectPasteText || '').split('\n').map(l => l.trim()).filter(Boolean);
                if (!lines.length) {
                    this._showToast('Validation', 'Enter at least one redirect value', 'error');
                    this.isSaving = false;
                    return;
                }
                const targetId = this._redirectPasteTargetId || this.selectedRedirectTargetId || null;
                const channelId = this.selectedRedirectTarget?.Channel__c || this._hostChannelId;
                const records = lines.map(val => ({
                    Name: val,
                    Redirect_Target__c: targetId,
                    Channel__c: channelId
                }));
                await saveBannerRedirectsBulk({ redirectsJson: JSON.stringify(records) });
                this._showToast(
                    'Success',
                    `${lines.length === 1 ? 'Redirect' : `${lines.length} redirects`} saved`,
                    'success'
                );
                if (targetId) this.selectedRedirectTargetId = this._canonicalRedirectTargetId(targetId);
            } else {
                const filled = this.redirectRows.filter(r => r.redirectValue.trim());
                if (!filled.length) {
                    this._showToast('Validation', 'Enter at least one redirect value', 'error');
                    this.isSaving = false;
                    return;
                }
                const records = filled.map(r => {
                    const existing = r.id ? this.allRedirects.find(item => idsMatch(item.Id, r.id)) : null;
                    return {
                        ...(r.id ? { Id: r.id } : {}),
                        Name: r.redirectValue.trim(),
                        Redirect_Target__c: r.redirectTargetId || null,
                        Channel__c: existing?.Channel__c || this.selectedRedirectTarget?.Channel__c || this._hostChannelId
                    };
                });
                await saveBannerRedirectsBulk({ redirectsJson: JSON.stringify(records) });
                this._showToast(
                    'Success',
                    `${filled.length === 1 ? 'Redirect' : `${filled.length} redirects`} saved`,
                    'success'
                );
            }
            this.isRedirectModalOpen = false;
            await this._refreshBannerView();
        } catch (e) {
            this._showToast('Error', e.body?.message || e.message, 'error');
        } finally {
            this.isSaving = false;
        }
    }

    handleCloseRedirectModal() {
        this.isRedirectModalOpen = false;
    }

    handleDeleteRedirect(event) {
        this._pendingDeleteId = event.currentTarget.dataset.redirectid;
        this._pendingDeleteName = event.currentTarget.dataset.name || 'this redirect';
        this._pendingDeleteType = 'redirect';
        this.isDeleteModalOpen = true;
    }

    // ── Screen tabs (Placeholders) ───────────────────────────────────────

    handleScreenTabClick(event) {
        event.preventDefault();
        const id = event.currentTarget.dataset.id;
        if (id) {
            this.selectedScreenKey = id;
            this._scrollSelectedScreenIntoView();
        }
    }

    handleScreenMenuSelect(event) {
        const id = event.detail.value;
        if (id) {
            this.selectedScreenKey = id;
            this._scrollSelectedScreenIntoView();
        }
    }

    handleEditScreen() {
        if (!this.selectedScreen) return;
        this.editScreen = {
            key: this.selectedScreen.key,
            name: this.selectedScreen.key === NO_SCREEN ? '' : (this.selectedScreen.name || '')
        };
        this.isEditScreenModalOpen = true;
    }

    handleEditScreenNameChange(event) {
        this.editScreen = { ...this.editScreen, name: event.detail.value };
    }

    closeEditScreenModal() {
        this.isEditScreenModalOpen = false;
    }

    async handleSaveEditScreen() {
        const newName = (this.editScreen.name || '').trim();
        if (!newName) {
            this._showToast('Validation', 'Screen name is required.', 'warning');
            return;
        }
        const oldKey = this.editScreen.key;
        const toUpdate = this.allPlacements.filter(p => this._screenKey(p.App_Screen__c) === oldKey);
        if (!toUpdate.length) {
            this.isEditScreenModalOpen = false;
            return;
        }
        this.isSaving = true;
        try {
            const records = toUpdate.map(p => ({
                Id: p.Id,
                Name: p.Name,
                App_Screen__c: newName,
                Banner_Type__c: p.Banner_Type__c || null,
                Product_Family_Dict__c: p.Product_Family_Dict__c || null,
                Position_Description__c: p.Position_Description__c || null,
                Impact_Campaign_Score_Logic__c: p.Impact_Campaign_Score_Logic__c === true,
                Channel__c: p.Channel__c
            }));
            await saveBannerPlacementsBulk({ placementsJson: JSON.stringify(records) });
            this._showToast('Success', 'Screen name updated', 'success');
            this.isEditScreenModalOpen = false;
            await this._refreshBannerView();
            this.selectedScreenKey = this._screenKey(newName);
            this._ensureSelectedScreen();
        } catch (e) {
            this._showToast('Error', e.body?.message || e.message, 'error');
        } finally {
            this.isSaving = false;
        }
    }

    handleDeleteScreen() {
        if (!this.selectedScreen) return;
        this._pendingDeleteId = this.selectedScreen.key;
        this._pendingDeleteName = this.selectedScreen.name || 'this screen';
        this._pendingDeleteType = 'screen';
        this.isDeleteModalOpen = true;
    }

    // ── Placeholders ─────────────────────────────────────────────────────

    handlePlacementSort(event) {
        const col = event.currentTarget.dataset.col;
        if (!col) return;
        if (this.placementSortCol === col) {
            this.placementSortAsc = !this.placementSortAsc;
        } else {
            this.placementSortCol = col;
            this.placementSortAsc = true;
        }
    }

    handlePlacementSearch(event) {
        this.placementSearch = event.detail.value;
    }

    handlePlacementFamilyFilter(event) {
        this.placementFamily = event.detail.value || '';
    }

    handleNewPlacement() {
        if (!this._hostChannelId) {
            this._showToast('Validation', this.hostMissingMessage, 'warning');
            return;
        }
        this._placementChannelId = this._hostChannelId;
        this._placementMode = 'addRows';
        const row = newPlRow();
        if (this.selectedScreenKey && this.selectedScreenKey !== NO_SCREEN) {
            row.appScreen = this.selectedScreenKey;
        }
        this.placementRows = [row];
        this.isPlacementModalOpen = true;
    }

    handleEditPlacement(event) {
        const plid = event.currentTarget.dataset.plid;
        const found = this.allPlacements.find(p => p.Id === plid);
        const channelId = found?.Channel__c || this._hostChannelId;
        this._placementChannelId = channelId;
        this._placementMode = 'editOne';
        this.editPlacement = found
            ? { ...found, Channel__c: channelId }
            : { ...EMPTY_PLACEMENT(), Channel__c: channelId };
        this.isPlacementModalOpen = true;
    }

    handleEditAllPlacements() {
        if (!this._hostChannelId && !this.allPlacements.length) {
            this._showToast('Validation', this.hostMissingMessage, 'warning');
            return;
        }
        this._placementChannelId = this._hostChannelId;
        this._placementMode = 'editAll';
        this.placementRows = this.filteredPlacements.map(p => ({
            key: newKey(),
            id: p.Id,
            placeholderId: p.Name || '',
            appScreen: p.App_Screen__c || '',
            bannerTypeId: p.Banner_Type__c || '',
            productFamilyId: p.Product_Family_Dict__c || '',
            description: p.Position_Description__c || '',
            impact: p.Impact_Campaign_Score_Logic__c === true,
            channelId: p.Channel__c || this._hostChannelId
        }));
        if (!this.placementRows.length) this.placementRows = [newPlRow()];
        this.isPlacementModalOpen = true;
    }

    handlePlacementFieldChange(event) {
        this.editPlacement = {
            ...this.editPlacement,
            [event.currentTarget.dataset.field]: event.detail.value || null
        };
    }

    handlePlacementImpactChange(event) {
        this.editPlacement = {
            ...this.editPlacement,
            Impact_Campaign_Score_Logic__c: event.target.checked === true
        };
    }

    handlePlacementRowImpactChange(event) {
        const key = event.currentTarget.dataset.key;
        const checked = event.target.checked === true;
        this.placementRows = this.placementRows.map(r =>
            r.key === key ? { ...r, impact: checked } : r
        );
    }

    handlePlacementRowChange(event) {
        const key = event.currentTarget.dataset.key;
        const rowField = event.currentTarget.dataset.rowfield;
        this.placementRows = this.placementRows.map(r =>
            r.key === key ? { ...r, [rowField]: event.detail.value } : r
        );
    }

    handleAddPlacementRow() {
        this.placementRows = [...this.placementRows, newPlRow()];
    }

    handleRemovePlacementRow(event) {
        const key = event.currentTarget.dataset.key;
        if (this.placementRows.length === 1) return;
        this.placementRows = this.placementRows.filter(r => r.key !== key);
    }

    async handleSavePlacement() {
        this.isSaving = true;
        try {
            if (this._placementMode === 'editOne') {
                if (!this.editPlacement.Name?.trim()) {
                    this._showToast('Validation', 'Placeholder ID is required', 'error');
                    this.isSaving = false;
                    return;
                }
                await saveBannerPlacement({ placementJson: JSON.stringify(this.editPlacement) });
                this._showToast('Success', 'Placeholder saved', 'success');
                this.selectedScreenKey = this._screenKey(this.editPlacement.App_Screen__c);
            } else {
                const filled = this.placementRows.filter(r => r.placeholderId.trim());
                if (!filled.length) {
                    this._showToast('Validation', 'Enter at least one Placeholder ID', 'error');
                    this.isSaving = false;
                    return;
                }
                const records = filled.map(r => ({
                    ...(r.id ? { Id: r.id } : {}),
                    Name: r.placeholderId.trim(),
                    App_Screen__c: r.appScreen.trim() || null,
                    Banner_Type__c: r.bannerTypeId || null,
                    Product_Family_Dict__c: r.productFamilyId || null,
                    Position_Description__c: r.description.trim() || null,
                    Impact_Campaign_Score_Logic__c: r.impact === true,
                    Channel__c: r.channelId || this._placementChannelId || this._hostChannelId
                }));
                await saveBannerPlacementsBulk({ placementsJson: JSON.stringify(records) });
                this._showToast(
                    'Success',
                    `${filled.length === 1 ? 'Placeholder' : `${filled.length} placeholders`} saved`,
                    'success'
                );
                this.selectedScreenKey = this._screenKey(filled[0].appScreen);
            }
            this.isPlacementModalOpen = false;
            await this._refreshBannerView();
            this._ensureSelectedScreen();
        } catch (e) {
            this._showToast('Error', e.body?.message || e.message, 'error');
        } finally {
            this.isSaving = false;
        }
    }

    handleDeletePlacement(event) {
        this._pendingDeleteId = event.currentTarget.dataset.plid;
        this._pendingDeleteName = event.currentTarget.dataset.name || 'this placeholder';
        this._pendingDeleteType = 'placement';
        this.isDeleteModalOpen = true;
    }

    handleClosePlacementModal() {
        this.isPlacementModalOpen = false;
    }

    _showToast(title, message, variant) {
        this.dispatchEvent(new ShowToastEvent({ title, message, variant }));
    }
}