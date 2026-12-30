trigger ChannelBannerPlacementTrigger on Channel_Banner_Placement__c (after insert, after update, after delete, after undelete) {
    MarketingCloudBannerPlaceholderSync.enqueueReconcile();
}
