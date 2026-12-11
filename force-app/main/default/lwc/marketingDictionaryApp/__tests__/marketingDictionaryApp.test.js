import { createElement } from 'lwc';
import MarketingDictionaryApp from 'c/marketingDictionaryApp';
import { resolveMainTab } from 'c/marketingDictionaryState';
import { calls } from './stubs/tabStub/tabStub';

const mockLoaded = [];

jest.mock('c/marketingDictionaryState', () => ({
    MAIN_TAB_VALUES: ['person', 'product', 'offer', 'campaign', 'scoring', 'channel', 'app', 'contentTags', 'blackout', 'locale'],
    persistMainTab: jest.fn(tab => tab),
    resolveMainTab: jest.fn(() => 'person')
}));
const mockStub = name => {
    mockLoaded.push(name);
    return require('./stubs/tabStub/tabStub');
};
jest.mock('c/marketingDictionaryPersonTab', () => mockStub('person'));
jest.mock('c/marketingDictionaryProductTab', () => mockStub('product'));
jest.mock('c/marketingDictionaryOfferTab', () => mockStub('offer'));
jest.mock('c/marketingDictionaryCampaignTab', () => mockStub('campaign'));
jest.mock('c/marketingDictionaryScoringTab', () => mockStub('scoring'));
jest.mock('c/marketingDictionaryChannelTab', () => mockStub('channel'));
jest.mock('c/marketingDictionaryAppTab', () => mockStub('app'));
jest.mock('c/marketingDictionaryContentTaggingTab', () => mockStub('contentTags'));
jest.mock('c/marketingDictionaryBlackoutTab', () => mockStub('blackout'));
jest.mock('c/marketingDictionaryLocaleTab', () => mockStub('locale'));

const flush = async () => {
    for (let i = 0; i < 10; i++) await Promise.resolve();
    await new Promise(resolve => setTimeout(resolve, 0));
};
const tabEl = (element, value) => Array.from(element.shadowRoot.querySelectorAll('lightning-tab')).find(tab => tab.value === value);
const content = (element, value) => element.shadowRoot.querySelector(`[data-tab="${value}"]`);

async function mount() {
    const element = createElement('c-marketing-dictionary-app', { is: MarketingDictionaryApp });
    document.body.appendChild(element);
    await flush();
    await new Promise(resolve => requestAnimationFrame(resolve));
    return element;
}

async function open(element, value) {
    tabEl(element, value).dispatchEvent(new CustomEvent('active'));
    await flush();
}

describe('c-marketing-dictionary-app', () => {
    afterEach(() => {
        while (document.body.firstChild) document.body.removeChild(document.body.firstChild);
        mockLoaded.length = 0;
        calls.length = 0;
    });

    // Mock factories run once per file, so mockLoaded is only meaningful in this first test.
    it('loads only the opened tab and shows a spinner in the others', async () => {
        const element = await mount();
        expect(mockLoaded).toEqual(['person']);
        expect(content(element, 'person')).not.toBeNull();
        expect(content(element, 'product')).toBeNull();
        expect(tabEl(element, 'product').querySelector('lightning-spinner')).not.toBeNull();
    });

    it('loads the restored tab first', async () => {
        resolveMainTab.mockReturnValueOnce('locale');
        const element = await mount();
        expect(content(element, 'locale')).not.toBeNull();
        expect(content(element, 'person')).toBeNull();
    });

    it('loads a tab on first opening and keeps loaded tabs mounted', async () => {
        const element = await mount();
        await open(element, 'scoring');
        expect(content(element, 'scoring')).not.toBeNull();
        await open(element, 'person');
        await open(element, 'scoring');
        expect(content(element, 'person')).not.toBeNull();
        expect(content(element, 'scoring')).not.toBeNull();
        expect(content(element, 'offer')).toBeNull();
    });

    it('asks the Person tab to refresh its counts when it is opened again', async () => {
        const element = await mount();
        await open(element, 'product');
        calls.length = 0;
        await open(element, 'person');
        expect(calls).toEqual([{ method: 'refreshCounts', tab: 'person' }]);
    });

    it('passes channel availability to the Blackout tab, also when that tab loads later', async () => {
        const element = await mount();
        await open(element, 'channel');
        content(element, 'channel').dispatchEvent(new CustomEvent('channelactivechange', { detail: { channelId: 'c1', isActive: false } }));
        await flush();
        expect(calls.filter(call => call.method === 'handleChannelAvailabilityChange')).toHaveLength(0);
        await open(element, 'blackout');
        expect(calls).toContainEqual({ method: 'handleChannelAvailabilityChange', tab: 'blackout', channelId: 'c1', isActive: false });
    });
});
