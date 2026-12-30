import { createElement } from 'lwc';
import MarketingDictionaryAppTab from 'c/marketingDictionaryAppTab';
import getChannelRecords from '@salesforce/apex/MarketingDictionaryManagerController.getChannelRecords';
import getBannerIntentTargets from '@salesforce/apex/MarketingDictionaryManagerController.getBannerIntentTargets';
import getBannerIntentRecords from '@salesforce/apex/MarketingDictionaryManagerController.getBannerIntentRecords';
import getBannerPlacementRecords from '@salesforce/apex/MarketingDictionaryManagerController.getBannerPlacementRecords';
import getBannerRedirectTargets from '@salesforce/apex/MarketingDictionaryManagerController.getBannerRedirectTargets';
import getBannerRedirectRecords from '@salesforce/apex/MarketingDictionaryManagerController.getBannerRedirectRecords';
import getProductOfferingCatalogue from '@salesforce/apex/MarketingDictionaryManagerController.getProductOfferingCatalogue';

jest.mock('@salesforce/apex/MarketingDictionaryManagerController.getChannelRecords', () => {
    const { createApexTestWireAdapter } = require('@salesforce/sfdx-lwc-jest');
    return { default: createApexTestWireAdapter(jest.fn()) };
}, { virtual: true });
jest.mock('@salesforce/apex/MarketingDictionaryManagerController.getBannerIntentTargets', () => ({ default: jest.fn() }), { virtual: true });
jest.mock('@salesforce/apex/MarketingDictionaryManagerController.getBannerIntentRecords', () => ({ default: jest.fn() }), { virtual: true });
jest.mock('@salesforce/apex/MarketingDictionaryManagerController.getBannerPlacementRecords', () => ({ default: jest.fn() }), { virtual: true });
jest.mock('@salesforce/apex/MarketingDictionaryManagerController.getBannerRedirectTargets', () => ({ default: jest.fn() }), { virtual: true });
jest.mock('@salesforce/apex/MarketingDictionaryManagerController.getBannerRedirectRecords', () => ({ default: jest.fn() }), { virtual: true });
jest.mock('@salesforce/apex/MarketingDictionaryManagerController.saveIntentTarget', () => ({ default: jest.fn() }), { virtual: true });
jest.mock('@salesforce/apex/MarketingDictionaryManagerController.deleteIntentTarget', () => ({ default: jest.fn() }), { virtual: true });
jest.mock('@salesforce/apex/MarketingDictionaryManagerController.saveBannerIntentsBulk', () => ({ default: jest.fn() }), { virtual: true });
jest.mock('@salesforce/apex/MarketingDictionaryManagerController.deleteBannerIntent', () => ({ default: jest.fn() }), { virtual: true });
jest.mock('@salesforce/apex/MarketingDictionaryManagerController.saveRedirectTarget', () => ({ default: jest.fn() }), { virtual: true });
jest.mock('@salesforce/apex/MarketingDictionaryManagerController.deleteRedirectTarget', () => ({ default: jest.fn() }), { virtual: true });
jest.mock('@salesforce/apex/MarketingDictionaryManagerController.saveBannerRedirectsBulk', () => ({ default: jest.fn() }), { virtual: true });
jest.mock('@salesforce/apex/MarketingDictionaryManagerController.deleteBannerRedirect', () => ({ default: jest.fn() }), { virtual: true });
jest.mock('@salesforce/apex/MarketingDictionaryManagerController.saveBannerPlacement', () => ({ default: jest.fn() }), { virtual: true });
jest.mock('@salesforce/apex/MarketingDictionaryManagerController.saveBannerPlacementsBulk', () => ({ default: jest.fn() }), { virtual: true });
jest.mock('@salesforce/apex/MarketingDictionaryManagerController.deleteBannerPlacement', () => ({ default: jest.fn() }), { virtual: true });
jest.mock('@salesforce/apex/MarketingDictionaryManagerController.getProductOfferingCatalogue', () => ({ default: jest.fn() }), { virtual: true });

const flush = async () => {
    for (let i = 0; i < 12; i++) await Promise.resolve();
};

const CHANNELS = [{
    Id: 'a0V000000000001AAA',
    Name: 'Banner',
    Is_Active__c: true,
    Channel_Banner_Intent_Targets__r: [],
    Channel_Banner_Intents__r: [],
    Channel_Banner_Placements__r: [],
    Channel_Banner_Types__r: []
}];

describe('c-marketing-dictionary-app-tab redirects', () => {
    afterEach(() => {
        while (document.body.firstChild) document.body.removeChild(document.body.firstChild);
        jest.clearAllMocks();
    });

    it('shows the Redirects tab under Intents and lists website redirects', async () => {
        getProductOfferingCatalogue.mockResolvedValue([]);
        getBannerIntentTargets.mockResolvedValue([]);
        getBannerIntentRecords.mockResolvedValue([]);
        getBannerPlacementRecords.mockResolvedValue([]);
        getBannerRedirectTargets.mockResolvedValue([
            { Id: 'a0r000000000001AAA', Name: 'History', Channel__c: 'a0V000000000001AAA' }
        ]);
        getBannerRedirectRecords.mockResolvedValue([
            {
                Id: 'a0s000000000001AAA',
                Name: 'web_SHOW_HISTORY',
                Channel__c: 'a0V000000000001AAA',
                Redirect_Target__c: 'a0r000000000001AAA',
                Redirect_Target__r: { Name: 'History' }
            }
        ]);

        const element = createElement('c-marketing-dictionary-app-tab', { is: MarketingDictionaryAppTab });
        document.body.appendChild(element);
        getChannelRecords.emit(CHANNELS);
        await flush();

        const tabs = [...element.shadowRoot.querySelectorAll('.vtab-sidebar button')].map(btn => btn.textContent.trim());
        expect(tabs).toEqual(['Intents', 'Redirects', 'Placeholders']);

        element.shadowRoot.querySelector('button[data-tab="redirects"]').click();
        await flush();

        expect(element.shadowRoot.textContent).toContain('Website Screens');
        expect(element.shadowRoot.textContent).toContain('History');
        expect(element.shadowRoot.textContent).toContain('web_SHOW_HISTORY');
        const addRedirects = Array.from(element.shadowRoot.querySelectorAll('lightning-button'))
            .find(btn => btn.label === 'Add Redirects');
        expect(addRedirects).not.toBeUndefined();
    });
});
