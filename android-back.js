import { App } from "@capacitor/app";
import { Capacitor } from "@capacitor/core";

if (Capacitor.isNativePlatform()) {
    App.addListener("backButton", () => {
        const navigation =
            window.history.state?.__proaryNavigation;

        if (navigation?.view === "list") {
            window.handleProaryBack();
        } else {
            App.exitApp();
        }
    });
}