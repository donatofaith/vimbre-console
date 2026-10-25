select cron.schedule('vimbre-console-broadcasts','* * * * *','select private.console_delivery_tick();');
