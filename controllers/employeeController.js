const employeeService = require('../services/employeeService');

const getRequestData = (req) => ({
  ...req.body,
  ...req.query,
  ...req.params
});

const responseStatus = (resp, successStatus = 200) =>
  resp.statusCode || (resp.success ? successStatus : 500);

const createEmployee = async (req, res, next) => {
  try {
    const resp = await employeeService.createEmployee(getRequestData(req));
    if (resp.success) {
      res.status(responseStatus(resp, 201)).send({ success: true, message: resp.message,data: resp.data });
    } else {
      res.status(responseStatus(resp)).send({ success: false, message: resp.message });
    }
  } catch (err) {
    res.status(500).send({ success: false, message: err.message });
  }
}

const updateEmployee = async (req, res, next) => {
  try {
    const requestData = getRequestData(req);
    const resp = await employeeService.updateEmployee(requestData.id, requestData);
    if (resp.success) {
      res.status(responseStatus(resp)).send({ success: true, message: resp.message });
    } else {
      res.status(responseStatus(resp)).send({ success: false, message: resp.message });
    }
  } catch (err) {
    res.status(500).send({ success: false, message: err.message });
  }
}

const getEmployee = async (req, res, next) => {
  try {
    const resp = await employeeService.getEmployee(getRequestData(req).id);
    if (resp.success) {
      res.status(responseStatus(resp)).send({ success: true, message: resp.message, data: resp.data });
    } else {
      res.status(responseStatus(resp)).send({ success: false, message: resp.message });
    }
  } catch (err) {
    res.status(500).send({ success: false, message: err.message });
  }
}

const getEmployeeNameList = async (req, res, next) => {
  try {
    const resp = await employeeService.getEmployeeNameList(getRequestData(req));
    if (resp.success) {
      res.status(responseStatus(resp)).send({ success: true, message: resp.message, data: resp.data });
    } else {
      res.status(responseStatus(resp)).send({ success: false, message: resp.message });
    }
  } catch (err) {
    res.status(500).send({ success: false, message: err.message });
  }
}

const getEmployeeId = async (req, res, next) => {
  try {
    const resp = await employeeService.getEmployeeId(getRequestData(req));
    if (resp.success) {
      res.status(responseStatus(resp)).send({ success: true, message: resp.message, data: resp.data });
    } else {
      res.status(responseStatus(resp)).send({ success: false, message: resp.message });
    }
  } catch (err) {
    res.status(500).send({ success: false, message: err.message });
  }
}

module.exports = {
  createEmployee,
  updateEmployee,
  getEmployee,
  getEmployeeNameList,
  getEmployeeId
};