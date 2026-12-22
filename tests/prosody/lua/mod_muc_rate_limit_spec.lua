-- Unit tests for mod_muc_rate_limit.lua
-- Run with busted from resources/prosody-plugins/:
--   busted ../../tests/prosody/lua/mod_muc_rate_limit_spec.lua
--
-- Stubs Prosody dependencies so no Prosody installation is needed.

local function new_queue(max_size)
    local items = {};
    local head = 1;
    local tail = 0;

    return {
        push = function (_, item)
            if (tail - head + 1) >= max_size then
                return false;
            end
            tail = tail + 1;
            items[tail] = item;
            return true;
        end;
        pop = function ()
            if head > tail then
                return nil;
            end
            local item = items[head];
            items[head] = nil;
            head = head + 1;
            return item;
        end;
        count = function ()
            return tail - head + 1;
        end;
    };
end

local function new_throttle(max)
    local balance = max;

    return {
        poll = function (_, amount)
            if balance >= amount then
                balance = balance - amount;
                return true;
            end
            return false;
        end;
        refill = function (_, amount)
            balance = amount;
        end;
    };
end

local function load_module(queue_max_size)
    local hooks = {};
    local full_queue_hits = 0;

    package.loaded['util.queue'] = {
        new = function (size)
            return new_queue(queue_max_size or size);
        end;
    };
    package.loaded['util.throttle'] = {
        create = function (rate)
            return new_throttle(rate);
        end;
    };
    package.loaded['util.timer'] = {
        add_task = function () end;
    };
    package.loaded['util.stanza'] = {
        error_reply = function (stanza, err_type, err_condition, text)
            return {
                condition = err_condition;
                original = stanza;
                text = text;
                type = err_type;
            };
        end;
    };
    package.loaded['core.statsmanager'] = {
        measure = function (_, name)
            return function ()
                if name:find('full_queue', 1, true) then
                    full_queue_hits = full_queue_hits + 1;
                end
            end;
        end;
    };

    _G.module = {
        name = 'muc_rate_limit';
        log = function () end;
        get_option_number = function (_, name, default)
            if name == 'muc_rate_joins' then
                return 1;
            end
            return default;
        end;
        hook = function (_, event_name, handler)
            hooks[event_name] = handler;
        end;
    };

    dofile('mod_muc_rate_limit.lua');

    return {
        get_full_queue_hits = function ()
            return full_queue_hits;
        end;
        pre_join = hooks['muc-occupant-pre-join'];
    };
end

local function make_event(room, from)
    local sent = {};
    local origin = {
        conn = {};
        send = function (stanza)
            table.insert(sent, stanza);
        end;
    };
    local stanza = {
        attr = { from = from };
    };

    return {
        origin = origin;
        room = room;
        stanza = stanza;
    }, sent;
end

describe('mod_muc_rate_limit', function ()
    it('replies with resource-constraint error when throttle is exhausted and join queue is full', function ()
        local env = load_module(1);
        local room = { jid = 'test@conference.localhost' };

        -- 1st join consumes the single throttle token and proceeds normally.
        local ev1, sent1 = make_event(room, 'u1@localhost/1');
        assert.is_nil(env.pre_join(ev1));
        assert.equal(0, #sent1);

        -- 2nd join exceeds throttle and fills the 1-slot queue.
        local ev2, sent2 = make_event(room, 'u2@localhost/1');
        assert.is_true(env.pre_join(ev2));
        assert.equal(0, #sent2);

        -- 3rd join hits a full queue while throttle is still exhausted.
        local ev3, sent3 = make_event(room, 'u3@localhost/1');
        assert.is_true(env.pre_join(ev3));
        assert.equal(1, #sent3);
        assert.equal('wait', sent3[1].type);
        assert.equal('resource-constraint', sent3[1].condition);
        assert.equal(1, env.get_full_queue_hits());
    end);

    it('replies with resource-constraint error when timer is active and join queue is full', function ()
        local env = load_module(1);
        local room = { jid = 'test@conference.localhost' };

        -- 1st join consumes throttle; 2nd join fills the 1-slot queue and starts timer.
        assert.is_nil(env.pre_join(make_event(room, 'u1@localhost/1')));
        assert.is_true(env.pre_join(make_event(room, 'u2@localhost/1')));
        assert.is_true(room.join_rate_queue_timer);

        -- Refill throttle so the 3rd join enters the `if room.join_rate_queue_timer` branch.
        room.join_rate_throttle:refill(1);

        local ev3, sent3 = make_event(room, 'u3@localhost/1');
        assert.is_true(env.pre_join(ev3));
        assert.equal(1, #sent3);
        assert.equal('wait', sent3[1].type);
        assert.equal('resource-constraint', sent3[1].condition);
        assert.equal(1, env.get_full_queue_hits());
    end);

    it('queues join without error when timer is active and queue has space', function ()
        local env = load_module(2);
        local room = { jid = 'test@conference.localhost' };

        assert.is_nil(env.pre_join(make_event(room, 'u1@localhost/1')));
        assert.is_true(env.pre_join(make_event(room, 'u2@localhost/1')));

        room.join_rate_throttle:refill(1);

        local ev3, sent3 = make_event(room, 'u3@localhost/1');
        assert.is_true(env.pre_join(ev3));
        assert.equal(0, #sent3);
        assert.equal(2, room.join_rate_presence_queue:count());
    end);
end);
