import { createElement } from 'lwc';
import MarketingDictionaryAppTab from 'c/marketingDictionaryAppTab';
import getChannelRecords from '@salesforce/apex/MarketingDictionaryManagerController.getChannelRecords';
import getBannerIntentTargets from '@salesforce/apex/MarketingDictionaryManagerController.getBannerIntentTargets';
import getBannerIntentRecords from '@salesforce/apex/MarketingDictionaryManagerController.getBannerIntentRecords';
import getBannerPlacementRecords from '@salesforce/apex/MarketingDictionaryManagerController.getBannerPlacementRecords';
import getBannerRedirectTargets from '@salesforce/apex/MarketingDictionaryManagerController.getBannerRedirectTargets';
import getBannerRedirectRecords from '@salesforce/apex/MarketingDictionaryManagerController.getBannerRedirectRecords';
import saveBannerPlacementsBulk from '@salesforce/apex/MarketingDictionaryManagerController.saveBannerPlacementsBulk';
import getProductOfferingCatalogue from '@salesforce/apex/MarketingDictionaryManagerController.getProductOfferingCatalogue';

jest.mock('@salesforce/apex/MarketingDictionaryManagerController.getChannelRecords', () => {
    const { createApexTestWireAdapter } = require('@salesforce/sfdx-lwc-jest');
    return { default: createApexTestWireAdapter(jest.fn()) };
}, { virtual: true });
jest.mock('@salesforce/apex/MarketingDictionaryManagerController.getBannerIntentTargets', () => ({ default: jest.fn() }), { virtual: true });
jest.mock('@salesforce/apex/MarketingDictionaryManagerController.getBannerIntentRecords', () => ({ default: jest.fn() }), { virtual: true });
jest.mock('@salesforce/apex/MarketingDictionaryManagerController.getBannerPlacementRecords', () => ({ default: jest.fn() }), { virtual: true });
jest.mock('@salesforce/apex/MarketingDictionaryManagerController.saveIntentTarget', () => ({ default: jest.fn() }), { virtual: true });
jest.mock('@salesforce/apex/MarketingDictionaryManagerController.deleteIntentTarget', () => ({ default: jest.fn() }), { virtual: true });
jest.mock('@salesforce/apex/MarketingDictionaryManagerController.saveBannerIntentsBulk', () => ({ default: jest.fn() }), { virtual: true });
jest.mock('@salesforce/apex/MarketingDictionaryManagerController.deleteBannerIntent', () => ({ default: jest.fn() }), { virtual: true });
jest.mock('@salesforce/apex/MarketingDictionaryManagerController.saveBannerPlacement', () => ({ default: jest.fn() }), { virtual: true });
jest.mock('@salesforce/apex/MarketingDictionaryManagerController.saveBannerPlacementsBulk', () => ({ default: jest.fn() }), { virtual: true });
jest.mock('@salesforce/apex/MarketingDictionaryManagerController.deleteBannerPlacement', () => ({ default: jest.fn() }), { virtual: true });
jest.mock('@salesforce/apex/MarketingDictionaryManagerController.getBannerRedirectTargets', () => ({ default: jest.fn() }), { virtual: true });
jest.mock('@salesforce/apex/MarketingDictionaryManagerController.getBannerRedirectRecords', () => ({ default: jest.fn() }), { virtual: true });
jest.mock('@salesforce/apex/MarketingDictionaryManagerController.saveRedirectTarget', () => ({ default: jest.fn() }), { virtual: true });
jest.mock('@salesforce/apex/MarketingDictionaryManagerController.deleteRedirectTarget', () => ({ default: jest.fn() }), { virtual: true });
jest.mock('@salesforce/apex/MarketingDictionaryManagerController.saveBannerRedirectsBulk', () => ({ default: jest.fn() }), { virtual: true });
jest.mock('@salesforce/apex/MarketingDictionaryManagerController.deleteBannerRedirect', () => ({ default: jest.fn() }), { virtual: true });
jest.mock('@salesforce/apex/MarketingDictionaryManagerController.getProductOfferingCatalogue', () => ({ default: jest.fn() }), { virtual: true });

const flush = async () => {
    for (let i = 0; i < 12; i++) await Promise.resolve();
};

const CHANNELS = [{
    Id: 'a0V000000000001AAA',
    Name: 'Banner',
    Is_Active__c: true,
    Channel_Banner_Types__r: [{ Id: 'bt1', Name: 'Hero' }],
    Channel_Banner_Intent_Targets__r: [],
    Channel_Banner_Intents__r: [],
    Channel_Banner_Placements__r: [
        { Id: 'p1', Name: 'PH_ACCOUNT_DETAILS_MAIN', App_Screen__c: 'ACCOUNT_DETAILS' }
    ]
}];

const PLACEMENTS = [
    {
        Id: 'p1',
        Name: 'PH_ACCOUNT_DETAILS_MAIN',
        App_Screen__c: 'ACCOUNT_DETAILS',
        Channel__c: 'a0V000000000001AAA',
        Banner_Type__c: 'bt1',
        Banner_Type__r: { Name: 'Hero' }
    },
    {
        Id: 'p2',
        Name: 'PH_HOME_MAIN',
        App_Screen__c: 'HOME_PAGE',
        Channel__c: 'a0V000000000001AAA'
    }
];

describe('c-marketing-dictionary-app-tab placeholders', () => {
    afterEach(() => {
        while (document.body.firstChild) document.body.removeChild(document.body.firstChild);
        jest.clearAllMocks();
    });

    async function mount() {
        getProductOfferingCatalogue.mockResolvedValue([]);
        getBannerIntentTargets.mockResolvedValue([]);
        getBannerIntentRecords.mockResolvedValue([]);
        getBannerPlacementRecords.mockResolvedValue(PLACEMENTS);
        getBannerRedirectTargets.mockResolvedValue([]);
        getBannerRedirectRecords.mockResolvedValue([]);
        const element = createElement('c-marketing-dictionary-app-tab', { is: MarketingDictionaryAppTab });
        document.body.appendChild(element);
        getChannelRecords.emit(CHANNELS);
        await flush();
        const placeholdersTab = Array.from(element.shadowRoot.querySelectorAll('button[role="tab"]'))
            .find(btn => btn.dataset.tab === 'placeholders');
        placeholdersTab.click();
        await flush();
        return element;
    }

    it('shows placeholders from the dedicated loader on a screen tab missing from the channel subquery', async () => {
        const element = await mount();
        const home = Array.from(element.shadowRoot.querySelectorAll('.target-tab-nav__btn'))
            .find(btn => btn.getAttribute('data-id') === 'HOME_PAGE');
        expect(home).not.toBeNull();
        home.click();
        await flush();
        expect(element.shadowRoot.textContent).toContain('PH_HOME_MAIN');
        expect(element.shadowRoot.textContent).not.toContain('No placeholders in this screen yet.');
    });

    it('reloads placeholders after saving onto a screen tab', async () => {
        const element = await mount();
        const home = Array.from(element.shadowRoot.querySelectorAll('.target-tab-nav__btn'))
            .find(btn => btn.getAttribute('data-id') === 'HOME_PAGE');
        home.click();
        await flush();

        saveBannerPlacementsBulk.mockResolvedValue();
        getBannerPlacementRecords.mockResolvedValue([
            ...PLACEMENTS,
            { Id: 'p3', Name: 'PH_HOME_NEW', App_Screen__c: 'HOME_PAGE', Channel__c: 'a0V000000000001AAA' }
        ]);

        Array.from(element.shadowRoot.querySelectorAll('lightning-button'))
            .find(btn => btn.label === 'Add Placeholders')
            .click();
        await flush();

        const idInput = Array.from(element.shadowRoot.querySelectorAll('lightning-input'))
            .find(input => input.label === 'Placeholder ID');
        idInput.value = 'PH_HOME_NEW';
        idInput.dispatchEvent(new CustomEvent('change', { detail: { value: 'PH_HOME_NEW' } }));
        await flush();

        const save = Array.from(element.shadowRoot.querySelectorAll('lightning-button'))
            .find(btn => btn.label === 'Save');
        save.click();
        await flush();

        expect(saveBannerPlacementsBulk).toHaveBeenCalled();
        const payload = JSON.parse(saveBannerPlacementsBulk.mock.calls[0][0].placementsJson);
        expect(payload[0].Name).toBe('PH_HOME_NEW');
        expect(payload[0].App_Screen__c).toBe('HOME_PAGE');
        expect(element.shadowRoot.textContent).toContain('PH_HOME_NEW');
    });
});
