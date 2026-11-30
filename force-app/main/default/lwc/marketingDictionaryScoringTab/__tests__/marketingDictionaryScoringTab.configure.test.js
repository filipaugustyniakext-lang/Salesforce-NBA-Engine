import { createElement } from 'lwc';
import MarketingDictionaryScoringTab from 'c/marketingDictionaryScoringTab';
import getCampaignRecords from '@salesforce/apex/MarketingDictionaryManagerController.getCampaignRecords';
import getScoringModelSettings from '@salesforce/apex/MarketingDictionaryManagerController.getScoringModelSettings';
import getData360DmoFields from '@salesforce/apex/MarketingDictionaryManagerController.getData360DmoFields';
import getData360DloFields from '@salesforce/apex/MarketingDictionaryManagerController.getData360DloFields';
import saveScoringModelSetting from '@salesforce/apex/MarketingDictionaryManagerController.saveScoringModelSetting';
import testScoreFormula from '@salesforce/apex/MarketingDictionaryManagerController.testScoreFormula';

jest.mock('@salesforce/apex/MarketingDictionaryManagerController.getCampaignRecords', () => {
    const { createApexTestWireAdapter } = require('@salesforce/sfdx-lwc-jest');
    return { default: createApexTestWireAdapter(jest.fn()) };
}, { virtual: true });
jest.mock('@salesforce/apex/MarketingDictionaryManagerController.getScoringModelSettings', () => {
    const { createApexTestWireAdapter } = require('@salesforce/sfdx-lwc-jest');
    return { default: createApexTestWireAdapter(jest.fn()) };
}, { virtual: true });
jest.mock('@salesforce/apex/MarketingDictionaryManagerController.getData360DmoFields', () => ({ default: jest.fn() }), { virtual: true });
jest.mock('@salesforce/apex/MarketingDictionaryManagerController.getData360DloFields', () => ({ default: jest.fn() }), { virtual: true });
jest.mock('@salesforce/apex/MarketingDictionaryManagerController.saveScoringModelSetting', () => ({ default: jest.fn() }), { virtual: true });
jest.mock('@salesforce/apex/MarketingDictionaryManagerController.testScoreFormula', () => ({ default: jest.fn() }), { virtual: true });
jest.mock('@salesforce/apex/MarketingDictionaryController.getProductFamilyDependencies', () => ({ default: jest.fn(() => Promise.resolve({})) }), { virtual: true });
jest.mock('@salesforce/apex/MarketingDictionaryController.getFamilyOfNeedsCustomerTypes', () => ({ default: jest.fn(() => Promise.resolve({})) }), { virtual: true });

const flush = () => new Promise(resolve => setTimeout(resolve, 0));
const COLUMNS = [
    { label: 'Model_Id__c', value: 'Model_Id__c' },
    { label: 'Score__c', value: 'Score__c' },
    { label: 'Calibrated__c', value: 'Calibrated__c' }
];

const q = (element, selector) => element.shadowRoot.querySelector(selector);
const field = (element, name) => q(element, `[data-field="${name}"]`);
const change = (node, detail) => node.dispatchEvent(new CustomEvent('change', { detail }));

async function openConfigureModal() {
    const element = createElement('c-marketing-dictionary-scoring-tab', { is: MarketingDictionaryScoringTab });
    document.body.appendChild(element);
    getCampaignRecords.emit([
        { Id: 'm1', Name: 'Churn model', Model_Id__c: 'CH1', Dictionary_Sub_Type__c: 'Scoring Model', Is_Active__c: true }
    ]);
    getScoringModelSettings.emit([]);
    await flush();
    q(element, 'button[data-tab="settings"]').click();
    await flush();
    Array.from(element.shadowRoot.querySelectorAll('lightning-button')).find(b => b.label === 'Configure Model').click();
    await flush();
    return element;
}

async function pickSource(element, detail) {
    change(q(element, 'c-data-cloud-source-picker'), detail);
    await flush();
}

async function pickModelAndDmo(element) {
    getData360DmoFields.mockResolvedValue(COLUMNS);
    change(field(element, 'Scoring_Model__c'), { value: 'm1' });
    await flush();
    await pickSource(element, { kind: 'dmo', apiName: 'Scores__dlm', label: 'Scores' });
}

describe('c-marketing-dictionary-scoring-tab configure model', () => {
    afterEach(() => {
        while (document.body.firstChild) document.body.removeChild(document.body.firstChild);
        jest.clearAllMocks();
    });

    it('asks for the model definition first and keeps the source picker disabled until one is chosen', async () => {
        const element = await openConfigureModal();
        expect(field(element, 'Scoring_Model__c').label).toBe('Model definition');
        expect(q(element, 'c-data-cloud-source-picker').disabled).toBe(true);
        expect(element.shadowRoot.textContent).not.toContain('Column mapping');
        expect(q(element, 'lightning-input[data-field="Data360_DMO__c"]')).toBeNull();

        change(field(element, 'Scoring_Model__c'), { value: 'm1' });
        await flush();
        expect(q(element, 'c-data-cloud-source-picker').disabled).toBe(false);
    });

    it('loads DMO columns when a DMO is picked and shows the column mapping section with tooltips', async () => {
        const element = await openConfigureModal();
        await pickModelAndDmo(element);

        expect(getData360DmoFields).toHaveBeenCalledWith({ dmoApiName: 'Scores__dlm' });
        expect(element.shadowRoot.textContent).toContain('Column mapping');
        expect(field(element, 'Source_Model_Id_Column__c').fieldLevelHelp).toContain('defines the model ID');
        expect(field(element, 'Model_Source__c').fieldLevelHelp).toContain('where the calculated scores are coming from');
        expect(field(element, 'Base_Score_Column__c').fieldLevelHelp).toContain('stores the base score');
        expect(field(element, 'Calibrated_Base_Score_Column__c').fieldLevelHelp).toContain('stores the calibrated base score');
        expect(field(element, 'Model_From_Date__c')).not.toBeNull();
        expect(field(element, 'Model_To_Date__c')).not.toBeNull();
    });

    it('loads DLO columns when a DLO is picked', async () => {
        const element = await openConfigureModal();
        getData360DloFields.mockResolvedValue(COLUMNS);
        change(field(element, 'Scoring_Model__c'), { value: 'm1' });
        await flush();
        await pickSource(element, { kind: 'dlo', apiName: 'Scores__dll', label: 'Scores' });

        expect(getData360DloFields).toHaveBeenCalledWith({ dloApiName: 'Scores__dll' });
        expect(getData360DmoFields).not.toHaveBeenCalled();
        expect(element.shadowRoot.textContent).toContain('Column mapping');
    });

    it('hides the column mapping again when the source is cleared', async () => {
        const element = await openConfigureModal();
        await pickModelAndDmo(element);
        await pickSource(element, { kind: 'dmo', apiName: '', label: '' });
        expect(element.shadowRoot.textContent).not.toContain('Column mapping');
    });

    it('shows a required free-text input when Model Source is Other', async () => {
        const element = await openConfigureModal();
        await pickModelAndDmo(element);
        expect(field(element, 'Model_Source_Other__c')).toBeNull();

        change(field(element, 'Model_Source__c'), { value: 'Other' });
        await flush();
        expect(field(element, 'Model_Source_Other__c').required).toBe(true);

        change(field(element, 'Model_Source__c'), { value: 'GCP' });
        await flush();
        expect(field(element, 'Model_Source_Other__c')).toBeNull();
    });

    it('shows a formula input only when Apply formula rule is ticked and prefills the mapped column', async () => {
        const element = await openConfigureModal();
        await pickModelAndDmo(element);
        change(field(element, 'Base_Score_Column__c'), { value: 'Score__c' });
        await flush();
        expect(q(element, 'lightning-textarea[data-score="base"]')).toBeNull();

        change(q(element, 'lightning-input[data-score="base"]'), { checked: true });
        await flush();
        const textarea = q(element, 'lightning-textarea[data-score="base"]');
        expect(textarea.value).toBe('"Score__c"');
        expect(q(element, 'lightning-textarea[data-score="calibrated"]')).toBeNull();

        change(q(element, 'lightning-input[data-score="base"]'), { checked: false });
        await flush();
        expect(q(element, 'lightning-textarea[data-score="base"]')).toBeNull();
    });

    it('tests the formula against the source object and shows the sample value', async () => {
        const element = await openConfigureModal();
        await pickModelAndDmo(element);
        change(field(element, 'Base_Score_Column__c'), { value: 'Score__c' });
        change(q(element, 'lightning-input[data-score="base"]'), { checked: true });
        await flush();
        change(q(element, 'lightning-textarea[data-score="base"]'), { value: '"Score__c" * 100' });
        await flush();
        testScoreFormula.mockResolvedValue({ sample: '42', type: 'DOUBLE' });

        Array.from(element.shadowRoot.querySelectorAll('lightning-button')).find(b => b.label === 'Test formula').click();
        await flush();
        expect(testScoreFormula).toHaveBeenCalledWith({
            objectApiName: 'Scores__dlm',
            objectType: 'DMO',
            formula: '"Score__c" * 100'
        });
        expect(element.shadowRoot.textContent).toContain('Sample value: 42');
    });

    it('blocks the save when Other has no text and sends the new fields when complete', async () => {
        const element = await openConfigureModal();
        const toasts = [];
        element.addEventListener('lightning__showtoast', e => toasts.push(e.detail));
        await pickModelAndDmo(element);
        change(field(element, 'Source_Model_Id_Column__c'), { value: 'Model_Id__c' });
        change(field(element, 'Model_Source__c'), { value: 'Other' });
        change(field(element, 'Base_Score_Column__c'), { value: 'Score__c' });
        change(field(element, 'Calibrated_Base_Score_Column__c'), { value: 'Calibrated__c' });
        change(field(element, 'Model_From_Date__c'), { value: '2026-01-01' });
        change(field(element, 'Model_To_Date__c'), { value: '2026-12-31' });
        change(q(element, 'lightning-input[data-score="base"]'), { checked: true });
        await flush();
        change(q(element, 'lightning-textarea[data-score="base"]'), { value: '"Score__c" / 10' });
        await flush();

        const save = () => Array.from(element.shadowRoot.querySelectorAll('lightning-button')).find(b => b.label === 'Save');
        save().click();
        await flush();
        expect(saveScoringModelSetting).not.toHaveBeenCalled();
        expect(toasts[0].message).toContain('Other model source');

        change(field(element, 'Model_Source_Other__c'), { value: ' Internal engine ' });
        await flush();
        saveScoringModelSetting.mockResolvedValue('a00');
        save().click();
        await flush();
        const { record, activateNow } = saveScoringModelSetting.mock.calls[0][0];
        expect(activateNow).toBe(false);
        expect(record).toMatchObject({
            Scoring_Model__c: 'm1',
            Data360_DMO__c: 'Scores__dlm',
            Data360_Object_Type__c: 'DMO',
            Model_Source__c: 'Other',
            Model_Source_Other__c: 'Internal engine',
            Base_Score_Formula_Mode__c: 'Custom',
            Base_Score_Formula__c: '"Score__c" / 10',
            Calibrated_Score_Formula_Mode__c: 'AsIs',
            Calibrated_Score_Formula__c: null
        });
    });
});
