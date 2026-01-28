"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    // Drop table if exists (in case of partial migration)
    await queryInterface
      .dropTable("vendor_custom_widgets", { cascade: true })
      .catch(() => {});

    await queryInterface.createTable("vendor_custom_widgets", {
      id: {
        allowNull: false,
        autoIncrement: true,
        primaryKey: true,
        type: Sequelize.INTEGER,
      },
      vendorId: {
        type: Sequelize.INTEGER,
        allowNull: true,
      },
      companyInformationId: {
        type: Sequelize.INTEGER,
        allowNull: true,
      },
      name: {
        type: Sequelize.STRING(100),
        allowNull: false,
      },
      widgetType: {
        type: Sequelize.ENUM("counter", "chart", "list"),
        allowNull: false,
        defaultValue: "counter",
      },
      // Table/Model source for the widget
      sourceModel: {
        type: Sequelize.STRING(50),
        allowNull: false,
      },
      // Aggregation type for counter widgets (count, sum, avg)
      aggregationType: {
        type: Sequelize.ENUM("count", "sum", "avg"),
        allowNull: true,
        defaultValue: "count",
      },
      // Column to aggregate for sum/avg
      aggregationColumn: {
        type: Sequelize.STRING(50),
        allowNull: true,
      },
      // Date filter type (today, this_week, this_month, this_year, custom, all)
      dateFilterType: {
        type: Sequelize.ENUM(
          "today",
          "this_week",
          "this_month",
          "this_year",
          "custom",
          "all",
        ),
        allowNull: true,
        defaultValue: "this_month",
      },
      // Column used for date filtering
      dateColumn: {
        type: Sequelize.STRING(50),
        allowNull: true,
        defaultValue: "createdAt",
      },
      // Chart configuration (type: line, bar, pie, doughnut)
      chartType: {
        type: Sequelize.ENUM("line", "bar", "pie", "doughnut"),
        allowNull: true,
      },
      // Chart group by column (for x-axis or pie segments)
      chartGroupBy: {
        type: Sequelize.STRING(50),
        allowNull: true,
      },
      // List widget: columns to display (JSON array)
      listColumns: {
        type: Sequelize.JSON,
        allowNull: true,
      },
      // List widget: limit of records
      listLimit: {
        type: Sequelize.INTEGER,
        allowNull: true,
        defaultValue: 5,
      },
      // List widget: sort column
      listSortColumn: {
        type: Sequelize.STRING(50),
        allowNull: true,
        defaultValue: "createdAt",
      },
      // List widget: sort direction
      listSortDirection: {
        type: Sequelize.ENUM("asc", "desc"),
        allowNull: true,
        defaultValue: "desc",
      },
      // Additional filters (JSON object)
      additionalFilters: {
        type: Sequelize.JSON,
        allowNull: true,
      },
      // Widget display config (icon, color, size, etc)
      displayConfig: {
        type: Sequelize.JSON,
        allowNull: true,
      },
      // Position in the dashboard grid
      position: {
        type: Sequelize.INTEGER,
        allowNull: false,
        defaultValue: 0,
      },
      // Grid column span (1 or 2)
      colSpan: {
        type: Sequelize.INTEGER,
        allowNull: false,
        defaultValue: 1,
      },
      isActive: {
        type: Sequelize.BOOLEAN,
        allowNull: false,
        defaultValue: true,
      },
      createdAt: {
        allowNull: false,
        type: Sequelize.DATE,
        defaultValue: Sequelize.literal("CURRENT_TIMESTAMP"),
      },
      updatedAt: {
        allowNull: false,
        type: Sequelize.DATE,
        defaultValue: Sequelize.literal("CURRENT_TIMESTAMP"),
      },
    });

    // Add index for faster queries
    await queryInterface.addIndex("vendor_custom_widgets", ["vendorId"]);
    await queryInterface.addIndex("vendor_custom_widgets", [
      "companyInformationId",
    ]);
    await queryInterface.addIndex("vendor_custom_widgets", ["isActive"]);
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.dropTable("vendor_custom_widgets");
  },
};
