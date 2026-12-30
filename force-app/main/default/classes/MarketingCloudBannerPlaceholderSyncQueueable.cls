public class MarketingCloudBannerPlaceholderSyncQueueable implements Queueable, Database.AllowsCallouts {
    public void execute(QueueableContext context) {
        MarketingCloudBannerPlaceholderSync.reconcileAll();
    }
}
