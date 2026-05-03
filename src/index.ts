import {
    AppStoreServerAPIClient,
    Environment,
    ResponseBodyV2,
    ResponseBodyV2DecodedPayload,
    SendTestNotificationResponse,
    SignedDataVerifier,
} from "@apple/app-store-server-library"
import express from "express"
import { readFile } from "node:fs/promises"
import path from "node:path"

const app = express()
app.use(express.json())

const environment =
    (Object.values(Environment).find((v) => v === process.env.APN_ENVIRONMENT) as Environment | undefined) ?? Environment.SANDBOX

const PORT = 3000

app.post("/", async (req, res) => {
    if (!process.env.APP_BUNDLE_ID) {
        console.error("Missing environments")
        res.status(500).json({ error: "Missing environments" })
        return
    }
    // appAppleId is required when the environment is Production
    if (environment === Environment.PRODUCTION && !process.env.APP_APPLE_ID) {
        console.error("App Apple ID required for Production environments")
        res.status(500).json({ error: "App Apple ID required for Production environments" })
        return
    }

    try {
        const rootCA: Buffer = await readFile(path.join(process.cwd(), "AppleRootCA-G3.cer"))
        const enableOnlineChecks = true
        const appAppleId = process.env.APP_APPLE_ID !== undefined ? Number(process.env.APP_APPLE_ID) : undefined
        const verifier = new SignedDataVerifier([rootCA], enableOnlineChecks, environment, process.env.APP_BUNDLE_ID, appAppleId)
        // ResponseBodyV2: https://developer.apple.com/documentation/appstoreservernotifications/responsebodyv2
        // Example: { signedPayload: 'eyJ...1FQ' }
        const notificationPayload = req.body as ResponseBodyV2 | undefined
        if (!notificationPayload || "signedPayload" in notificationPayload === false || !notificationPayload.signedPayload) {
            res.status(500).send("Notification payload not in expected format.")
            return
        }
        // ResponseBodyV2DecodedPayload: https://developer.apple.com/documentation/appstoreservernotifications/responsebodyv2decodedpayload
        // Example:
        // {
        //   notificationType: 'TEST',
        //   notificationUUID: 'a86ad295-b8e4-4e91-b207-7afd9a5d41e2',
        //   data: {
        //     bundleId: '...',
        //     environment: 'Sandbox'
        //   },
        //   version: '2.0',
        //   signedDate: 1777784712920
        // }
        const verifiedNotification: ResponseBodyV2DecodedPayload = await verifier.verifyAndDecodeNotification(
            notificationPayload.signedPayload,
        )
        console.log(verifiedNotification)
        res.json({ success: true })
    } catch (e) {
        console.error("Error processing notification: ", e)
        res.status(500).send("Error processing notification")
    }
})

// test endpoint for requesting a test notification
// https://developer.apple.com/documentation/AppStoreServerAPI/Request-a-Test-Notification
app.post("/test-notification", async (_req, res) => {
    if (!process.env.PRIVATE_KEY || !process.env.KEY_ID || !process.env.ISSUER_ID || !process.env.APP_BUNDLE_ID) {
        console.error("Missing environments")

        res.status(500).json({ error: "Missing environments" })
        return
    }
    try {
        const apiClient = new AppStoreServerAPIClient(
            process.env.PRIVATE_KEY,
            process.env.KEY_ID,
            process.env.ISSUER_ID,
            process.env.APP_BUNDLE_ID,
            environment,
        )

        const response: SendTestNotificationResponse = await apiClient.requestTestNotification()
        res.json(response)
    } catch (e) {
        console.error("Error sending test notification: ", e)
        res.status(500).json({ error: e })
    }
})

app.get("/test-notification", async (req, res) => {
    if (!process.env.PRIVATE_KEY || !process.env.KEY_ID || !process.env.ISSUER_ID || !process.env.APP_BUNDLE_ID) {
        console.error("Missing environments")

        res.status(500).json({ error: "Missing environments" })
        return
    }

    const token = req.query.token as string | undefined

    if (!token) {
        console.error("missing notification token")

        res.status(500).json({ error: "missing notification token" })
        return
    }

    try {
        const apiClient = new AppStoreServerAPIClient(
            process.env.PRIVATE_KEY,
            process.env.KEY_ID,
            process.env.ISSUER_ID,
            process.env.APP_BUNDLE_ID,
            environment,
        )

        const response = await apiClient.getTestNotificationStatus(token)
        res.json(response)
    } catch (e) {
        console.error("Error getting test notification status: ", e)
        res.status(500).json({ error: e })
    }
})

app.listen(PORT, () => {
    console.log(`Server listening on port ${PORT}`)
})

process.on("SIGINT", async () => {
    console.log("Shutting down server...")
    process.exit(0)
})
