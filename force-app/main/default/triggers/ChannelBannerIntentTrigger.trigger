trigger ChannelBannerIntentTrigger on Channel_Banner_Intent__c (after insert, after update, after delete, after undelete) {
    MarketingCloudBannerIntentSync.enqueueReconcile();
}
