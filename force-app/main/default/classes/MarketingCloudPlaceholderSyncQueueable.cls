public class MarketingCloudPlaceholderSyncQueueable implements Queueable, Database.AllowsCallouts {
    public void execute(QueueableContext context) {
        MarketingCloudBannerPlaceholderSync.reconcileAll();
    }
}
