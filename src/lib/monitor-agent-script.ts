export type MonitorAgentScriptInput = {
  agentName: string;
  endpoint: string;
  token: string;
};

export type MonitorAgentInstructionsInput = {
  agentName: string;
  routerIp: string | null;
  scriptFileName: string;
};

export function getMonitorAgentFileNames(agentName: string) {
  const safePart = agentName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "monitor";
  return {
    scriptFileName: `centrum-monitor-${safePart}.rsc`,
    instructionsFileName: `centrum-monitor-${safePart}-README.md`,
  };
}

export function buildMonitorAgentInstructions({ agentName, routerIp, scriptFileName }: MonitorAgentInstructionsInput) {
  const displayName = agentName.replace(/[\r\n]+/g, " ").trim() || "Centrum Monitor";
  const displayIp = routerIp?.replace(/[\r\n]+/g, " ").trim().split("/")[0] || "the monitoring router";

  return `# Centrum Service Monitor Setup — ${displayName}

This file explains how to install the generated Centrum monitoring agent on **${displayIp}** using MikroTik WinBox / RouterOS.

## Files

Keep these two generated files together:

- \`${scriptFileName}\` — RouterOS setup script. **Treat this file as sensitive because it contains this monitor's private credential.**
- This README — installation and verification steps. It does not contain the credential.

## Requirements

- MikroTik RouterOS **7.15 or newer**.
- The updated Centrum \`network-monitor\` function must be deployed before importing this script.
- The router must be able to reach the internet and the Centrum Supabase Edge Function over HTTPS.
- Use an administrator account with permission to create scripts, schedulers, ping targets, and use \`/tool fetch\`.

## Install with WinBox

1. Open **WinBox** and connect to **${displayIp}**.
2. Open **Files**.
3. Drag \`${scriptFileName}\` into the Files window, or use the upload control.
4. Open **Terminal** in WinBox.
5. Optional on RouterOS 7.16+: validate the file first without changing configuration:

   \`\`\`routeros
   /import file-name=\"${scriptFileName}\" verbose=yes dry-run
   \`\`\`

6. Import the uploaded file from a fresh terminal prompt:

   \`\`\`routeros
   /import file-name=\"${scriptFileName}\"
   \`\`\`

The generated file removes an older \`centrum-monitor\` script/scheduler with the same name, creates the new ones, enables the 30-second scheduler, and runs the monitor once immediately. It does **not** alter routes, firewall rules, PPPoE, queues, or customer configuration.

## Verify the installation

Run these commands in WinBox Terminal:

\`\`\`routeros
/system script print count-only where name=\"centrum-monitor\"
/system scheduler print where name=\"centrum-monitor\"
\`\`\`

The first command should print \`1\`. The scheduler should show \`interval=30s\` and should not have the disabled flag. The router pings its targets locally on that schedule and sends changes on the next check. Every 90 seconds it sends a refresh to confirm the router is still active, update latency, and check for changed assignments.

Run an immediate manual check whenever needed:

\`\`\`routeros
/system script run centrum-monitor
\`\`\`

Then return to **Centrum Admin → Network → Monitoring Agents** and check for a fresh heartbeat. After installing the script or rebooting the router, allow one scheduled run after the initial target download. In the service node list, reachable nodes should show the average round-trip time of their successful ping replies in milliseconds.

## If the scheduler is disabled

Enable it with:

\`\`\`routeros
/system scheduler enable [find where name=\"centrum-monitor\"]
\`\`\`

Run the script once immediately afterward:

\`\`\`routeros
/system script run centrum-monitor
\`\`\`

## Troubleshooting

### Check Centrum monitor logs

\`\`\`routeros
/log print where message~\"Centrum monitor\"
\`\`\`

Warnings here normally indicate an HTTPS/fetch problem or a failed report.

If importing the file fails, note RouterOS's first error and its line number. The install file and verbose import output can expose the monitor credential.

### Check that the router can ping its assigned nodes

Use the same IP shown for a service node in Centrum Admin:

\`\`\`routeros
/ping address=<NODE-IP> count=3
\`\`\`

If this router cannot reach a particular node, remove that node from this monitor's target list in Centrum Admin. Another monitoring agent can still watch it.

### Reinstall / rotate the monitor credential

If the setup file is lost or exposed, or you need to install a newer script, open **Network → Monitoring Agents** in Centrum Admin and click **Regenerate Setup**. Download the new \`.rsc\` and README, upload the new \`.rsc\` to WinBox, and import it. Regenerating immediately invalidates the installed script's credential, so update one monitoring router at a time.

### TLS certificate note

The current Centrum-generated RouterOS script uses \`check-certificate=no\` because the existing router setup previously did not trust the required HTTPS certificate chain. Once the router has the correct CA trust configured, change it to \`check-certificate=yes\`.

## Security cleanup

After the router is confirmed online:

- Store \`${scriptFileName}\` securely or delete the local copy if you do not need it.
- Do not send the \`.rsc\` file through public chat or email; it contains this monitor's private credential.
- If the file is exposed, use **Regenerate Setup** immediately.
`;
}

function bytesToHex(bytes: Uint8Array) {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function createMonitorAgentToken() {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return bytesToHex(bytes);
}

export async function sha256Hex(value: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return bytesToHex(new Uint8Array(digest));
}

export function buildMonitorAgentSetupScript({ agentName, endpoint, token }: MonitorAgentScriptInput) {
  const safeAgentName = agentName.replace(/[\r\n]+/g, " ").replaceAll('"', "'").trim() || "Centrum Monitor";
  const safeEndpoint = endpoint.replace(/[\r\n\"]/g, "");
  const safeToken = token.replace(/[^a-fA-F0-9]/g, "");

  return `# Centrum Service monitoring agent: ${safeAgentName}
# RouterOS 7.15+
# Generated by Centrum Admin. This credential belongs only to this monitor.
# If this script is exposed, regenerate it from Admin -> Network -> Monitoring Agents.
#
# This script only fetches assigned targets and reports ping status and latency.
# It does not modify routes, firewall, PPPoE, queues, or customer configuration.
#
# NOTE: check-certificate=no is retained for the current Centrum RouterOS setup.
# Once the router trusts the Supabase certificate chain, change it to yes.

# Parse the installer as one block before changing the installed monitor.
{
    :foreach job in=[/system scheduler find where name="centrum-monitor"] do={ /system scheduler remove $job; };
    :foreach installed in=[/system script find where name="centrum-monitor"] do={ /system script remove $installed; };

    /system script add name=centrum-monitor source={
        :local syncMonitor do={
            :if ([/system script job print count-only as-value where script="centrum-monitor"] > 1) do={ :return 0; };

            :local endpoint "${safeEndpoint}";
            :local monitorKey "${safeToken}";
            :local authHeader ("X-Centrum-Monitor-Key:" . $monitorKey);
            :global centrumMonitorTargets;
            :global centrumMonitorStates;
            :global centrumMonitorRefreshAt;
            :local uptimeNow [/system resource get uptime];
            :local refreshDue true;
            :if ([:typeof $centrumMonitorRefreshAt] = "time") do={
                :set refreshDue ($uptimeNow >= $centrumMonitorRefreshAt);
            };

            :local targets [:toarray ""];
            :if ([:typeof $centrumMonitorTargets] = "array") do={ :set targets $centrumMonitorTargets; };
            :local sentStates [:toarray ""];
            :if ([:typeof $centrumMonitorStates] = "array") do={ :set sentStates $centrumMonitorStates; };
            :local observedStates [:toarray ""];
            :local reportsJson "[";
            :local firstReport true;

            :foreach target in=$targets do={
                :local nodeId ($target->"id");
                :local targetIp [:tostr ($target->"ip")];
                :local pingReplies [/ping address=$targetIp count=3 interval=300ms as-value];
                :local received 0;
                :local totalRttNs 0;
                :foreach reply in=$pingReplies do={
                    :local roundTrip ($reply->"time");
                    :if (([:typeof $roundTrip] = "time") && ([:typeof ($reply->"status")] != "str")) do={
                        :set received ($received + 1);
                        :set totalRttNs ($totalRttNs + [:tonsec $roundTrip]);
                    };
                };

                :local state "down";
                :local latencyJson "null";
                :if ($received > 0) do={
                    :set state "up";
                    :set latencyJson ((($totalRttNs / $received) + 500000) / 1000000);
                };

                :local stateKey ($targetIp . "|" . $state);
                :set ($observedStates->$nodeId) $stateKey;
                :if ($refreshDue || (($sentStates->$nodeId) != $stateKey)) do={
                    :if (!$firstReport) do={ :set reportsJson ($reportsJson . ","); };
                    :set reportsJson ($reportsJson . "{\\\"node_id\\\":\\\"" . $nodeId . "\\\",\\\"ip\\\":\\\"" . $targetIp . "\\\",\\\"status\\\":\\\"" . $state . "\\\",\\\"latency_ms\\\":" . $latencyJson . "}");
                    :set firstReport false;
                };
            };

            :if ($firstReport && !$refreshDue) do={ :return 0; };
            :local body ("{\\\"sync_targets\\\":true,\\\"reports\\\":" . $reportsJson . "]}");
            :local payload;
            :onerror postError in={
                :local response [/tool fetch url=$endpoint http-method=post http-header-field=("Content-Type:application/json," . $authHeader) http-data=$body check-certificate=no output=user as-value];
                :set payload [:deserialize from=json value=($response->"data")];
            } do={
                :log warning ("Centrum monitor: failed to sync probes: " . $postError);
                :return 0;
            };

            :local updatedTargets ($payload->"targets");
            :if ((($payload->"ok") != true) || ([:typeof $updatedTargets] != "array")) do={
                :log warning "Centrum monitor: unexpected sync response";
                :return 0;
            };

            :set centrumMonitorTargets $updatedTargets;
            :set centrumMonitorStates $observedStates;
            :if ($refreshDue) do={ :set centrumMonitorRefreshAt ($uptimeNow + 90s); };
        };
        $syncMonitor;
    };

    :global centrumMonitorTargets;
    :global centrumMonitorStates;
    :global centrumMonitorRefreshAt;
    :set centrumMonitorTargets [:toarray ""];
    :set centrumMonitorStates [:toarray ""];
    :set centrumMonitorRefreshAt 0s;

    /system scheduler add name=centrum-monitor interval=30s on-event=centrum-monitor start-time=startup disabled=no;
    /system script run centrum-monitor;
}
`;
}
