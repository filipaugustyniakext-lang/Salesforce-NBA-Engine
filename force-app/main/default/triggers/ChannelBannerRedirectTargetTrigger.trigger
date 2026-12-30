trigger ChannelBannerRedirectTargetTrigger on Channel_Banner_Redirect_Target__c (after update, after delete, after undelete) {
    MarketingCloudBannerRedirectSync.enqueueReconcile();
}
