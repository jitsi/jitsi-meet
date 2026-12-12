TODO:
* Polls
* Speaker stats
* call duration

# Low-latency conference streaming to very large audiences

To have a low-latency conference with a very large audience, the media and
signaling load must be spread beyond what can be handled by a typical Jitsi
installation. A call with 10k participants requires around 50 bridges on decent
vms (8+ cores). The main participants of a conference with a very large
audience will share a main prosody, like with normal conferences, and
additional prosody vms are needed to support signaling to the audience.

The main prosody handles active participants and moderators who publish media up to
`jicofo.visitors.max-participants`, while subsequent participants connect to visitor
prosodies as viewers who receive media streams without adding signaling load to the main
prosody. When promotion is enabled, a moderator can promote a visitor into the main
prosody as a regular participant. Because visitor prosodies run on local ports (such as
`52691`–`52698` in an 8-instance setup) rather than resolvable DNS names, the main
prosody uses `s2sout_override` to route server-to-server traffic to them and
`s2s_whitelist` (which must also be enabled in the main MUC component's `modules_enabled`,
as described below) to restrict which domains can connect to the main room.

In the example configuration we use a 16 core machine. Eight of the cores are
used for the main prosody and other services (nginx, jicofo, etc) and the other
eight cores are used to run prosody services for visitors, i.e., "visitor
prosodies".

We consider 2000 participants per visitor node a safe value. So eight visitor
prosodies will be enough for one 10k participants meeting.

<img src="imgs/visitors-prosody.svg" alt="diagram of a central prosody connected to several visitor prosodies" width="500"/>

# Configuration
If using older than Prosody 0.12.4 you need to apply the patch - s2sout_override1.patch and s2sout_override2.patch.
Use the `pre-configure.sh` script to configure your system, passing it the
number of visitor prosodies to set up.
`./pre-configure.sh 8`

The script will configure once:
- `/usr/lib/systemd/system/prosody-v@.service` systemd unit template
- `jicofo.bridge.*` strategies in `/etc/jitsi/jicofo/jicofo.conf`

And for each visitor prosody:
- `/etc/prosody-v{i}` configuration folders (symlinking `/etc/prosody/certs`) and an enabled `prosody-v@{i}.service` unit
- a `focus@auth.meet.jitsi` user registered on each visitor prosody for Jicofo
- `jicofo.xmpp.visitors.v{i}.*` entries in `/etc/jitsi/jicofo/jicofo.conf`

Setting up configuration for the main prosody is a manual process:
- Add to the global `modules_enabled` list in `/etc/prosody/prosody.cfg.lua`:
```
      "s2s_bidi";
      "certs_s2soutinjection";
      "s2sout_override";
      "s2s_whitelist";
```

- Add the following config also in the general part (matching the number of prosodies you generated config for):
```
-- targets must be IPs, not hostnames
s2sout_override = {
    ["conference.v1.meet.jitsi"] = "tcp://127.0.0.1:52691";
    ["v1.meet.jitsi"] = "tcp://127.0.0.1:52691"; -- needed for v1.meet.jitsi->visitors.jitmeet.example.com
    ["polls.v1.meet.jitsi"] = "tcp://127.0.0.1:52691";
    ["conference.v2.meet.jitsi"] = "tcp://127.0.0.1:52692";
    ["v2.meet.jitsi"] = "tcp://127.0.0.1:52692";
    ["polls.v2.meet.jitsi"] = "tcp://127.0.0.1:52692";
    ["conference.v3.meet.jitsi"] = "tcp://127.0.0.1:52693";
    ["v3.meet.jitsi"] = "tcp://127.0.0.1:52693";
    ["polls.v3.meet.jitsi"] = "tcp://127.0.0.1:52693";
    ["conference.v4.meet.jitsi"] = "tcp://127.0.0.1:52694";
    ["v4.meet.jitsi"] = "tcp://127.0.0.1:52694";
    ["polls.v4.meet.jitsi"] = "tcp://127.0.0.1:52694";
    ["conference.v5.meet.jitsi"] = "tcp://127.0.0.1:52695";
    ["v5.meet.jitsi"] = "tcp://127.0.0.1:52695";
    ["polls.v5.meet.jitsi"] = "tcp://127.0.0.1:52695";
    ["conference.v6.meet.jitsi"] = "tcp://127.0.0.1:52696";
    ["v6.meet.jitsi"] = "tcp://127.0.0.1:52696";
    ["polls.v6.meet.jitsi"] = "tcp://127.0.0.1:52696";
    ["conference.v7.meet.jitsi"] = "tcp://127.0.0.1:52697";
    ["v7.meet.jitsi"] = "tcp://127.0.0.1:52697";
    ["polls.v7.meet.jitsi"] = "tcp://127.0.0.1:52697";
    ["conference.v8.meet.jitsi"] = "tcp://127.0.0.1:52698";
    ["v8.meet.jitsi"] = "tcp://127.0.0.1:52698";
    ["polls.v8.meet.jitsi"] = "tcp://127.0.0.1:52698";
}
-- allowed list of server-2-server connections
s2s_whitelist = {
    "conference.v1.meet.jitsi", "conference.v2.meet.jitsi", "conference.v3.meet.jitsi", "conference.v4.meet.jitsi",
    "conference.v5.meet.jitsi", "conference.v6.meet.jitsi", "conference.v7.meet.jitsi", "conference.v8.meet.jitsi",
    'polls.v1.meet.jitsi', 'polls.v2.meet.jitsi', 'polls.v3.meet.jitsi', 'polls.v4.meet.jitsi',
    'polls.v5.meet.jitsi', 'polls.v6.meet.jitsi', 'polls.v7.meet.jitsi', 'polls.v8.meet.jitsi'
};
```

- Make sure s2s is not in modules_disabled
- Add `"s2s_whitelist";` to the `modules_enabled` of the main MUC component (`Component "conference.jitmeet.example.com" "muc"`).
  This step is required. A component inherits only a small fixed set of the global modules, and `s2s_whitelist` is not one
  of them, so the entry in the global `modules_enabled` applies only to the virtual hosts. With the module loaded, the main
  MUC accepts s2s connections only from the domains in `s2s_whitelist`, and sends over s2s only to them. Without it, the
  main MUC accepts s2s connections from any domain, for example the client domains of the visitor nodes (`v1.meet.jitsi`).
- Add `"muc_resource_validate";` to the `modules_enabled` of the main MUC component, if it is not there. The visitor
  template loads the module on the MUC of the visitor node, and the occupants of the main room are mirrored to that MUC,
  so the main MUC and the visitor nodes must apply the same check. If the main MUC accepted a resource that a visitor
  node refuses, the visitors would not see that participant.
- Enable `"visitors";` module under the main virtual host (e.g. [here](https://github.com/jitsi/jitsi-meet/blob/f42772ec5bcc87ff6de17423d36df9bcad6e770d/doc/debian/jitsi-meet-prosody/prosody.cfg.lua-jvb.example#L57))
  You can add under main virtual host the config: `visitors_ignore_list = { "recorder.jitmeet.example.com" }` to ignore jibri and transcribers from the visitor logic and use them only in the main prosody conference.
- Create the visitors component in /etc/prosody/conf.d/jitmeet.example.com.cfg.lua:
```
Component "visitors.jitmeet.example.com" "visitors_component"
  auto_allow_visitor_promotion = true
  admins = { "focus@auth.jitmeet.example.com" }
```
- Make sure you add the correct upstreams to nginx config
```
upstream v1 {
    zone upstreams 64K;
    server 127.0.0.1:52801;
    keepalive 2;
}
upstream v2 {
    zone upstreams 64K;
    server 127.0.0.1:52802;
    keepalive 2;
}
```

After configuring you can set the maximum number of main participants, before
redirecting to visitors.
```
hocon -f /etc/jitsi/jicofo/jicofo.conf set "jicofo.visitors.enabled" true
hocon -f /etc/jitsi/jicofo/jicofo.conf set "jicofo.visitors.max-participants" 30
```
Now restart prosody and jicofo
```
service prosody restart
service jicofo restart
service nginx restart
```

Now after the main 30 participants join, the rest will be visitors using the
visitor nodes.

To enable promotion where visitors need to be approved by a moderator to join the meeting:
  - you need to switch `auto_allow_visitor_promotion = false`.
  - You need to enable http requests to jicofo by editing config.js and adding an nginx rule for it.
    - In /etc/jitsi/meet/jitmeet.example.com-config.js uncomment conferenceRequestUrl.
    - In jitsi-meet nginx config make sure you have the conference-request location rules.

# Authentication
The template configures the visitor virtual host (`vX.meet.jitsi`) with `authentication = 'jitsi-anonymous'`,
whatever authentication the main prosody uses. Visitor prosodies do not have the user accounts of the main prosody,
so `internal_hashed`, LDAP and other account-based authentication on the main prosody does not apply to visitors.

If visitors need to authenticate, the only option is to use tokens (JWT) on the visitor prosodies as well:
- In each visitor prosody config, switch the visitor virtual host to `authentication = 'token'` and use the same
  `app_id` and `app_secret` (or `asap_key_server`) as the main prosody.
- Do not set `allow_empty_token = true` on the visitor virtual host. With it, clients without a token can still join
  as visitors, unless the room has `allowUnauthenticatedAccess` set to `false`.
- Add `"token_verification";` to the `modules_enabled` of the visitor MUC component
  (`Component 'conference.vX.meet.jitsi' 'muc'`).
- Check the `sub` claim of the tokens. On a visitor prosody the room address is `room@conference.vX.meet.jitsi`.
  With domain verification on (`enable_domain_verification`, default `true`), a token with `sub` set to the main
  domain (`jitmeet.example.com`) is refused, because its rooms are expected at `conference.jitmeet.example.com`.
  Tokens are accepted on the visitor prosodies when one of these is true:
  - `sub` is `*`;
  - the rooms are in tenants (`[tenant]room`, with `muc_domain_mapper` on the visitor MUC component) and `sub` is
    the tenant;
  - `enable_domain_verification = false` is set on the visitor virtual host. The `room` claim of the token is still
    checked.
