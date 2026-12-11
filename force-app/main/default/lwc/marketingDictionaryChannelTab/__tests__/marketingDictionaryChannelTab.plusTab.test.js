import { createElement } from 'lwc';
import MarketingDictionaryChannelTab from 'c/marketingDictionaryChannelTab';
import getChannelRecords from '@salesforce/apex/MarketingDictionaryManagerController.getChannelRecords';

jest.mock('@salesforce/apex/MarketingDictionaryManagerController.getChannelRecords', () => {
    const { createApexTestWireAdapter } = require('@salesforce/sfdx-lwc-jest');
    return { default: createApexTestWireAdapter(jest.fn()) };
}, { virtual: true });
jest.mock('@salesforce/apex/MarketingDictionaryManagerController.getPersonRecords', () => {
    const { createApexTestWireAdapter } = require('@salesforce/sfdx-lwc-jest');
    return { default: createApexTestWireAdapter(jest.fn()) };
}, { virtual: true });
jest.mock('@salesforce/apex/MarketingDictionaryManagerController.saveChannelRecord', () => ({ default: jest.fn() }), { virtual: true });
jest.mock('@salesforce/apex/MarketingDictionaryManagerController.toggleChannelActive', () => ({ default: jest.fn() }), { virtual: true });
jest.mock('@salesforce/apex/MarketingDictionaryManagerController.deleteDictionaryRecord', () => ({ default: jest.fn() }), { virtual: true });
jest.mock('@salesforce/apex/MarketingDictionaryManagerController.saveCooldownRecord', () => ({ default: jest.fn() }), { virtual: true });
jest.mock('@salesforce/apex/MarketingDictionaryManagerController.deleteCooldownRecord', () => ({ default: jest.fn() }), { virtual: true });
jest.mock('@salesforce/apex/MarketingDictionaryManagerController.saveBlackoutDayRule', () => ({ default: jest.fn() }), { virtual: true });
jest.mock('@salesforce/apex/MarketingDictionaryManagerController.deleteBlackoutDayRule', () => ({ default: jest.fn() }), { virtual: true });
jest.mock('@salesforce/apex/MarketingDictionaryManagerController.saveBannerPlacement', () => ({ default: jest.fn() }), { virtual: true });
jest.mock('@salesforce/apex/MarketingDictionaryManagerController.saveBannerPlacementsBulk', () => ({ default: jest.fn() }), { virtual: true });
jest.mock('@salesforce/apex/MarketingDictionaryManagerController.deleteBannerPlacement', () => ({ default: jest.fn() }), { virtual: true });
jest.mock('@salesforce/apex/MarketingDictionaryManagerController.getProductOfferingCatalogue', () => ({ default: jest.fn(() => Promise.resolve([])) }), { virtual: true });
jest.mock('@salesforce/apex/MarketingDictionaryManagerController.saveIntentTarget', () => ({ default: jest.fn() }), { virtual: true });
jest.mock('@salesforce/apex/MarketingDictionaryManagerController.deleteIntentTarget', () => ({ default: jest.fn() }), { virtual: true });
jest.mock('@salesforce/apex/MarketingDictionaryManagerController.saveBannerIntent', () => ({ default: jest.fn() }), { virtual: true });
jest.mock('@salesforce/apex/MarketingDictionaryManagerController.saveBannerIntentsBulk', () => ({ default: jest.fn() }), { virtual: true });
jest.mock('@salesforce/apex/MarketingDictionaryManagerController.deleteBannerIntent', () => ({ default: jest.fn() }), { virtual: true });
jest.mock('c/marketingDictionaryRenamePrompt', () => ({ confirmDictionaryRenameIfNeeded: jest.fn().mockResolvedValue(true) }), { virtual: true });
jest.mock('c/marketingDictionaryDeleteHelper', () => ({
    runDictionaryDeleteWithDependencyCheck: jest.fn(),
    isDependencyBlockedMessage: jest.fn(),
    fetchDictionaryDeleteReport: jest.fn(),
    reportHasDependencies: jest.fn().mockReturnValue(false)
}), { virtual: true });

const flush = () => new Promise(resolve => setTimeout(resolve, 0));

const CHANNELS = [{
    Id: 'ch1',
    Name: 'Email',
    Is_Active__c: true,
    Channel_Cooldowns__r: [],
    Blackout_Day_Rules__r: [],
    Channel_Banner_Types__r: [],
    Channel_Banner_Intent_Targets__r: [],
    Channel_Banner_Intents__r: [],
    Channel_Banner_Placements__r: []
}];

describe('c-marketing-dictionary-channel-tab plus tab', () => {
    afterEach(() => {
        while (document.body.firstChild) document.body.removeChild(document.body.firstChild);
        jest.clearAllMocks();
    });

    it('removes the top New Channel button and opens create from the sidebar plus tab', async () => {
        const element = createElement('c-marketing-dictionary-channel-tab', { is: MarketingDictionaryChannelTab });
        document.body.appendChild(element);
        getChannelRecords.emit(CHANNELS);
        await flush();

        const topNew = Array.from(element.shadowRoot.querySelectorAll('lightning-button'))
            .find(b => b.label === 'New Channel');
        expect(topNew).toBeUndefined();

        const addWrap = element.shadowRoot.querySelector('.ch-sidebar__add');
        expect(addWrap).not.toBeNull();
        const plus = addWrap.querySelector('lightning-button');
        expect(plus).not.toBeNull();
        expect(plus.label).toBe('New Channel Definition');
        expect(plus.iconName).toBe('utility:add');
        expect(plus.variant).toBe('neutral');
        expect(plus.stretch).toBe(true);
        expect(element.shadowRoot.querySelector('.ch-sidebar__list')).not.toBeNull();
        plus.click();
        await flush();

        expect(element.shadowRoot.querySelector('.slds-modal')).not.toBeNull();
        expect(element.shadowRoot.textContent).toContain('New Channel');
    });
});
