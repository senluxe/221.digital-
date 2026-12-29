const { essais } = require('./essais');
module.exports.lancer = (sql, ref) => essais(sql, [['001_centre.sql', require('../../supabase/centre/001_centre.sql')], ['002_alertes_communication.sql', require('../../supabase/centre/002_alertes_communication.sql')]], ref);
