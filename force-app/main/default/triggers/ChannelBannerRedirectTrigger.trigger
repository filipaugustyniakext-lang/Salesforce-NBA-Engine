trigger ChannelBannerRedirectTrigger on Channel_Banner_Redirect__c (after insert, after update, after delete, after undelete) {
    MarketingCloudBannerRedirectSync.enqueueReconcile();
}
