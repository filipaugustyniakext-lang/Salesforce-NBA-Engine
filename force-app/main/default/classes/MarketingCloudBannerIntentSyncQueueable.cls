public class MarketingCloudBannerIntentSyncQueueable implements Queueable, Database.AllowsCallouts {
    public void execute(QueueableContext context) {
        MarketingCloudBannerIntentSync.reconcileAll();
    }
}
