import { createElement } from 'lwc';
import DataCloudSourcePicker from 'c/dataCloudSourcePicker';
import searchDataCloudSources from '@salesforce/apex/CampaignExclusionController.searchDataCloudSources';

jest.mock('@salesforce/apex/CampaignExclusionController.searchDataCloudSources', () => ({ default: jest.fn() }), { virtual: true });

const flushPromises = () => Promise.resolve().then(() => Promise.resolve());

function build(props = {}) {
    const element = createElement('c-data-cloud-source-picker', { is: DataCloudSourcePicker });
    Object.assign(element, props);
    document.body.appendChild(element);
    return element;
}

const search = (element, text) => {
    const input = element.shadowRoot.querySelector('input.dcsp-search-input');
    input.value = text;
    input.dispatchEvent(new CustomEvent('input'));
};
const tile = (element, value) => element.shadowRoot.querySelector(`button[data-value="${value}"]`);

describe('c-data-cloud-source-picker', () => {
    beforeEach(() => jest.useFakeTimers());
    afterEach(() => {
        jest.useRealTimers();
        while (document.body.firstChild) document.body.removeChild(document.body.firstChild);
        jest.clearAllMocks();
    });

    it('offers only DMO and DLO tiles, DMO selected by default', async () => {
        const element = build();
        await flushPromises();
        const tiles = element.shadowRoot.querySelectorAll('button.dcsp-source-btn');
        expect(tiles).toHaveLength(2);
        expect(tile(element, 'dmo').classList.contains('dcsp-source-btn--selected')).toBe(true);
        expect(tile(element, 'dlo').classList.contains('dcsp-source-btn--selected')).toBe(false);
    });

    it('does not search before two characters are typed', async () => {
        const element = build();
        search(element, 'a');
        jest.advanceTimersByTime(1000);
        await flushPromises();
        expect(searchDataCloudSources).not.toHaveBeenCalled();
        expect(element.shadowRoot.textContent).toContain('Type at least 2 characters');
    });

    it('searches the active kind after the debounce and fires change on selection', async () => {
        searchDataCloudSources.mockResolvedValue([{ apiName: 'Scores__dlm', label: 'Scores' }]);
        const element = build();
        const handler = jest.fn();
        element.addEventListener('change', handler);

        search(element, 'sco');
        expect(searchDataCloudSources).not.toHaveBeenCalled();
        jest.advanceTimersByTime(400);
        await flushPromises();
        expect(searchDataCloudSources).toHaveBeenCalledWith({ kind: 'dmo', searchTerm: 'sco' });

        const radio = element.shadowRoot.querySelector('input[type="radio"]');
        expect(radio).not.toBeNull();
        radio.dispatchEvent(new CustomEvent('change'));
        expect(handler).toHaveBeenCalledTimes(1);
        expect(handler.mock.calls[0][0].detail).toEqual({ kind: 'dmo', apiName: 'Scores__dlm', label: 'Scores' });
    });

    it('searches DLOs when the DLO tile is chosen and clears the value on kind change', async () => {
        searchDataCloudSources.mockResolvedValue([{ apiName: 'Scores__dll', label: 'Scores' }]);
        const element = build({ kind: 'dmo', value: 'Scores__dlm' });
        const handler = jest.fn();
        element.addEventListener('change', handler);

        tile(element, 'dlo').click();
        expect(handler.mock.calls[0][0].detail).toEqual({ kind: 'dlo', apiName: '', label: '' });

        element.kind = 'dlo';
        element.value = '';
        await flushPromises();
        search(element, 'sco');
        jest.advanceTimersByTime(400);
        await flushPromises();
        expect(searchDataCloudSources).toHaveBeenCalledWith({ kind: 'dlo', searchTerm: 'sco' });
    });

    it('shows the selected object as a pill and clears it on remove', async () => {
        const element = build({ kind: 'dmo', value: 'Scores__dlm', valueLabel: 'Scores' });
        const handler = jest.fn();
        element.addEventListener('change', handler);
        await flushPromises();
        const pill = element.shadowRoot.querySelector('lightning-pill');
        expect(pill.label).toBe('Scores (Scores__dlm)');
        pill.dispatchEvent(new CustomEvent('remove'));
        expect(handler.mock.calls[0][0].detail).toEqual({ kind: 'dmo', apiName: '', label: '' });
    });
});
