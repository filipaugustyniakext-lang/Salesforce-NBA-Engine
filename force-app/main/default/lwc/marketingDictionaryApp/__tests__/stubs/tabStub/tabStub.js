import { LightningElement, api } from 'lwc';

export const calls = [];

export default class TabStub extends LightningElement {
    @api refreshCounts() {
        calls.push({ method: 'refreshCounts', tab: this.getAttribute('data-tab') });
    }

    @api handleChannelAvailabilityChange(channelId, isActive) {
        calls.push({ method: 'handleChannelAvailabilityChange', tab: this.getAttribute('data-tab'), channelId, isActive });
    }
}
