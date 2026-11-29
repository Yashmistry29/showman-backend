const PriceServices = require('../services/priceServices');

const getRequestData = (req) => ({
  ...req.body,
  ...req.query,
  ...req.params
});

const responseStatus = (resp, successStatus = 200) =>
  resp.statusCode || (resp.success ? successStatus : 500);

const addPrice = async (req, res, next) => {
  try {
    const resp = await PriceServices.addPrice(getRequestData(req));
    if (resp.success == true) {
      res.status(responseStatus(resp, 201)).send({ success: true, message: resp.message });
    }
    else {
      res.status(responseStatus(resp)).send({ success: false, message: resp.message });
    }

  } catch (err) {
    res.status(500).send({ success: false, message: err.message });
  }
}

const getPrice = async (req, res, next) => {
  try {
    const resp = await PriceServices.getPrice(getRequestData(req));
    if (resp.success == true) {
      res.status(responseStatus(resp)).send({ success: true, message: resp.message ,data:resp.data});
    }
    else {
      res.status(responseStatus(resp)).send({ success: false, message: resp.message });
    }

  } catch (err) {
    res.status(500).send({ success: false, message: err.message });
  }
}

module.exports = {
  getPrice,
  addPrice,
}