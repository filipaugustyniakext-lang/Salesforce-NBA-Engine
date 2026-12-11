import { LightningElement, track } from 'lwc';
import {
    MAIN_TAB_VALUES,
    persistMainTab,
    resolveMainTab
} from 'c/marketingDictionaryState';

// Keep these as string literals: the platform only resolves import() specifiers it can analyze statically.
const TAB_LOADERS = {
    person: () => import('c/marketingDictionaryPersonTab'),
    product: () => import('c/marketingDictionaryProductTab'),
    offer: () => import('c/marketingDictionaryOfferTab'),
    campaign: () => import('c/marketingDictionaryCampaignTab'),
    scoring: () => import('c/marketingDictionaryScoringTab'),
    channel: () => import('c/marketingDictionaryChannelTab'),
    app: () => import('c/marketingDictionaryAppTab'),
    contentTags: () => import('c/marketingDictionaryContentTaggingTab'),
    blackout: () => import('c/marketingDictionaryBlackoutTab'),
    locale: () => import('c/marketingDictionaryLocaleTab')
};

export default class MarketingDictionaryApp extends LightningElement {
    @track activeTab = 'person';
    _channelAvailability = {};
    _readyForUserTabChanges = false;
    _restoredTab = 'person';
    /** Tab value to component constructor, filled the first time each tab is opened; loaded tabs stay mounted. */
    @track tabCtors = {};
    _tabLoads = {};

    connectedCallback() {
        this._restoredTab = resolveMainTab();
        this.activeTab = this._restoredTab;
        this._loadTab(this._restoredTab);
        // eslint-disable-next-line @lwc/lwc/no-async-operation
        requestAnimationFrame(() => {
            this._readyForUserTabChanges = true;
        });
    }

    handleMainTabActive(event) {
        const nextTab = event?.target?.value;
        if (!nextTab || !MAIN_TAB_VALUES.includes(nextTab)) {
            return;
        }
        this._loadTab(nextTab);

        if (!this._readyForUserTabChanges) {
            if (nextTab === this._restoredTab) {
                this.activeTab = nextTab;
            }
            return;
        }

        this.activeTab = persistMainTab(nextTab);
        if (nextTab === 'person') {
            const personTab = this.template.querySelector('[data-tab="person"]');
            if (personTab) personTab.refreshCounts();
        }
    }

    handleChannelActiveChange(event) {
        this._channelAvailability = {
            ...this._channelAvailability,
            [event.detail.channelId]: event.detail.isActive
        };
        this._applyChannelAvailability();
    }

    handleNavigateToPerson(event) {
        const subTab = event?.detail?.subTab || 'audienceType';
        this._loadTab('person').then(() => {
            this.activeTab = persistMainTab('person');
            // Wait a tick so the person tab host exists if it was just loaded.
            // eslint-disable-next-line @lwc/lwc/no-async-operation
            requestAnimationFrame(() => {
                const personTab = this.template.querySelector('[data-tab="person"]');
                if (personTab && typeof personTab.openSubTab === 'function') {
                    personTab.openSubTab(subTab);
                }
                if (personTab && typeof personTab.refreshCounts === 'function') {
                    personTab.refreshCounts();
                }
            });
        });
    }

    renderedCallback() {
        this._applyChannelAvailability();
    }

    _applyChannelAvailability() {
        const blackoutTab = this.template.querySelector('[data-tab="blackout"]');
        if (blackoutTab) {
            Object.entries(this._channelAvailability).forEach(([channelId, isActive]) => {
                blackoutTab.handleChannelAvailabilityChange(channelId, isActive);
            });
        }
    }

    _loadTab(tabValue) {
        const loader = TAB_LOADERS[tabValue];
        if (!loader || this._tabLoads[tabValue]) {
            return this._tabLoads[tabValue];
        }
        this._tabLoads[tabValue] = loader()
            .then(module => {
                this.tabCtors = { ...this.tabCtors, [tabValue]: module.default };
            })
            .catch(error => {
                delete this._tabLoads[tabValue];
                // eslint-disable-next-line no-console
                console.error(`Marketing Dictionary: could not load the ${tabValue} tab`, error);
            });
        return this._tabLoads[tabValue];
    }
}
